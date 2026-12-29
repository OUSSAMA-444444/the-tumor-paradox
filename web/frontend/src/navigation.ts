export const repository = 'https://github.com/OUSSAMA-444444/the-tumor-paradox'

export const sections = [
  { path: '/mri-lab', title: 'MRI Lab' },
  { path: '/models', title: 'Models' },
  { path: '/experiments', title: 'Experiments' },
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
