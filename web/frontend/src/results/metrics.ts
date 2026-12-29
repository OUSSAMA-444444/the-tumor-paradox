export const models = ['A1', 'A2', 'B1', 'B2'] as const
export type Model = typeof models[number]
export const classes = ['Meningioma', 'Glioma', 'Pituitary tumor']
export const percent = (value: number) => value.toFixed(2) + '%'

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

export function metrics(matrix: number[][]) {
  const perClass = matrix.map((row, i) => {
    const actual = sum(row)
    const predicted = sum(matrix.map(r => r[i]))
    const correct = row[i]
    return {
      actual, correct,
      precision: 100 * correct / predicted,
      recall: 100 * correct / actual,
      f1: 200 * correct / (actual + predicted),
    }
  })
  const total = sum(perClass.map(c => c.actual))
  const correct = sum(perClass.map(c => c.correct))
  const mean = (key: 'f1' | 'precision' | 'recall') => sum(perClass.map(c => c[key])) / perClass.length
  return {
    perClass, total, correct,
    scores: {
      'Macro F1': mean('f1'),
      Accuracy: 100 * correct / total,
      'Macro precision': mean('precision'),
      'Macro recall': mean('recall'),
    },
  }
}
