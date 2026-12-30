// The New Year decorations take themselves down: the greeting at the top of the
// home page after 15 January, the coupons' own after 31 January.
const until = (day: string) => Date.now() < Date.parse(`${day}T00:00:00+05:30`);
export const isGreeting = until("2027-01-16");
export const isNewYear = until("2027-02-01");
