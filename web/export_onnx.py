"""Export only the verified inference tensors, never the training archive or MRI files."""

import hashlib
import json
import os
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
from torch import nn

from web.backend.app.inference import ROOT, Runtime
from web.backend.app.main import DEFAULT_ARCHIVE


def export(model):
    """Dynamic native-size graph. Batch is always one, with no resizing before pooling."""
    nodes, tensors = [], []

    def const(array):
        name = f"constant_{len(tensors)}"
        tensors.append(numpy_helper.from_array(np.asarray(array), name=name))
        return name

    def op(kind, *inputs, name=None, **attrs):
        output = name or f"value_{len(nodes)}"
        nodes.append(helper.make_node(kind, inputs, [output], **attrs))
        return output

    def spatial_shape(x):
        return op("Shape", x, start=2)

    features = "image"
    for block in model.backbone:
        for layer in block:
            if isinstance(layer, nn.Conv2d):
                if layer.bias is not None or layer.groups != 1 or layer.dilation != (1, 1):
                    raise ValueError("Unexpected convolution configuration")
                features = op("Conv", features, const(layer.weight.numpy()),
                              strides=layer.stride, pads=layer.padding * 2)
            elif isinstance(layer, nn.GroupNorm):
                # Each group is one instance-normalization channel over C/G * H * W.
                groups = layer.num_groups
                grouped = op("Reshape", features, const([1, groups, -1]))
                unit = op("InstanceNormalization", grouped, const(np.ones(groups, np.float32)),
                          const(np.zeros(groups, np.float32)), epsilon=layer.eps)
                unit = op("Reshape", unit, op("Shape", features))
                scaled = op("Mul", unit, const(layer.weight.numpy().reshape(1, -1, 1, 1)))
                features = op("Add", scaled, const(layer.bias.numpy().reshape(1, -1, 1, 1)))
            elif isinstance(layer, nn.ReLU):
                features = op("Relu", features)
            else:
                raise ValueError(f"Unexpected layer {type(layer)}")

    descriptor = op("Flatten", op("GlobalAveragePool", features))
    weights = model.head.weight.numpy()
    cam_weights = weights[:, :128].copy()
    if model.pooling_kind == "spp":
        # AdaptiveAvgPool2d(2) overlaps the middle row/column for odd extents.
        shape = spatial_shape(features)
        half = op("Div", shape, const([2, 2]))
        cells = []
        for y in range(2):
            for x in range(2):
                start = op("Mul", half, const([y, x]))
                end = op("Sub", shape, op("Mul", half, const([1-y, 1-x])))
                patch = op("Slice", features, start, end, const([2, 3]))
                cells.append(op("GlobalAveragePool", patch))
        pyramid = op("Flatten", op("Concat", *cells, axis=3))
        descriptor = op("Concat", descriptor, pyramid, axis=1)
        cam_weights += weights[:, 128:].reshape(3, 128, 4).sum(axis=2)

    logits = op("Gemm", descriptor, const(weights), const(model.head.bias.numpy()), transB=1)
    op("Softmax", logits, axis=1, name="probabilities")

    # Each average pool bin distributes its head coefficient across its pixels.
    # The spatial mean gradient therefore equals the sum of those coefficients
    # divided by H*W, even for overlapping bins. Keep the actual Grad-CAM scale.
    area = op("Cast", op("ReduceProd", spatial_shape(features)), to=TensorProto.FLOAT)
    weighted = op("Conv", features, const(cam_weights[:, :, None, None]))
    maps = op("Relu", op("Div", weighted, area))
    size = op("Concat", const([1, 3]), spatial_shape("image"), axis=0)
    op("Resize", maps, "", "", size, mode="linear", coordinate_transformation_mode="half_pixel",
       name="heatmaps")

    def info(name, dims):
        return helper.make_tensor_value_info(name, TensorProto.FLOAT, dims)

    graph = helper.make_graph(nodes, model.model_id, [info("image", [1, 1, "h", "w"])],
                              [info("probabilities", [1, 3]), info("heatmaps", [1, 3, "h", "w"])], tensors)
    result = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)], ir_version=8)
    onnx.checker.check_model(result, full_check=True)
    return result.SerializeToString()


def main():
    archive = Path(os.getenv("TUMOR_CHECKPOINTS", str(DEFAULT_ARCHIVE))).expanduser()
    runtime = Runtime(archive, "cpu")
    if runtime.margins != {"A1": None, "A2": None, "B1": 20, "B2": 20}:
        raise ValueError("Unexpected crop policy")
    assets = ROOT / "web/frontend/public/models"
    manifest = ROOT / "web/frontend/src/experiments/manifest.json"
    files = {key: export(model) for key, model in runtime.models.items()}
    digests = {key: hashlib.sha256(data).hexdigest() for key, data in files.items()}
    assets.mkdir(exist_ok=True)
    for key, data in files.items():
        (assets / f"{key}.onnx").write_bytes(data)
        print(key, len(data), digests[key])
    manifest.write_text(json.dumps(dict(catalog=runtime.catalog.model_dump(mode="json"),
                                        minStd=runtime.min_std, sha256=digests), indent=2) + "\n")


if __name__ == "__main__":
    main()
