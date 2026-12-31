// PetroTins docs FAQ — data only, so copy edits never touch markup.
// Rendered by components/petro-tins/FaqList.astro on /petro-tins/docs.

export interface FaqItem { q: string; a: string; }

export const PETRO_FAQ: FaqItem[] = [
  {
    q: 'Does PetroTins connect to my bank?',
    a: "No. Never. You enter numbers manually. Nothing connects to your bank, brokerage, or any financial account. That's a design decision, not a limitation.",
  },
  {
    q: 'Where is my data stored?',
    a: "In a secure database tied to your account. It's never sold, shared, or used for advertising. You can delete your account at any time from the dropdown menu in the top-right corner — everything goes with it, permanently.",
  },
  {
    q: 'Does the balance update automatically when I log a payment?',
    a: "No. A card's or loan's balance is the one you type on its line, and the bar and the interest estimate follow it. Payments and charges you log are kept as a record. After you pay, type the new balance from the company's site or your statement.",
  },
  {
    q: 'Is the interest I see what I was really charged?',
    a: 'It is once you type it from your statement. Until then you see an estimate that starts with "about": the balance times the APR, divided by 12. A card you pay off every month shows no interest.',
  },
  {
    q: 'Can I use PetroTins and Almstins with the same account?',
    a: 'Yes. One login works for both. PetroTins is for personal finance (debt, budget, bills). Almstins is for crypto portfolio tracking and bookkeeping. Same account, separate dashboards.',
  },
  {
    q: 'Is there a mobile app?',
    a: 'Not yet. PetroTins is a web app that works in your mobile browser. A dedicated mobile app is on the roadmap.',
  },
  {
    q: 'What happens if I delete a tin?',
    a: 'The tin moves to the Deleted list at the bottom of the dashboard with everything in it, including the months saved for a card or loan, and the totals update right away. Bring back returns it as it was. It is gone for good only when you choose Delete forever.',
  },
  {
    q: 'Can multiple people share one account?',
    a: "Not yet — accounts are individual. Use the Splits Tin to track shared expenses between people who each have their own account, or use one person's account as the shared tracker.",
  },
];
