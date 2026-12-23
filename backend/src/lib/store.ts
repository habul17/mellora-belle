// The shop's public contact details, for emails. The website's copy lives in
// frontend/src/lib/business.ts — the backend can't import frontend code, so
// when one changes, change the other.
export const store = {
    name: "Mellora Belle",
    email: "mellorabelle.in@gmail.com",
    phone: "+91 73043 88689",
    dispatchDays: "1-2 working days",
    deliveryDays: "3-7 working days",
    refundDays: "5-7 working days",
    returnWindowDays: 2,
};
