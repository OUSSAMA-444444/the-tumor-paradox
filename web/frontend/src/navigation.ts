export const repository = 'https://github.com/OUSSAMA-444444/the-tumor-paradox'

export const sections = [
  { path: '/mri-lab', title: 'MRI Lab' },
  { path: '/models', title: 'Models' },
  {
    path: '/experiments',
    title: 'Experiments',
    question: 'What changes when the tumor is hidden?',
    detail: 'We compare the same whole-image model on three views. One shows the original slice, one hides the tumor and one hides an equally sized patch of surrounding tissue.',
    scope: 'Live predictions are unavailable on this page. These models classify three tumor types and cannot determine whether a tumor is present.',
  },
  {
    path: '/results',
    title: 'Results',
    question: 'Does a tighter crop improve classification?',
    detail: 'The two crop models improved patient-level Macro F1 in development cross-validation. On 47 held-out patients, the benefit was inconclusive.',
    scope: 'Both views included the tumor. These scores alone cannot tell us which features the models used.',
  },
  {
    path: '/about',
    title: 'About',
    question: 'The team at ENSA Tétouan',
    detail: 'Oussama Touate, Mehdi El Alami, Soulama Doubie Judicail Noe and Zakaria Ammar investigate what brain MRI classifiers learn from tumors and surrounding anatomy.',
    scope: 'Supervised by Anas Belcaid.',
  },
]
