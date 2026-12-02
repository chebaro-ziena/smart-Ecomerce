export const BRAND_NAME = "KINETIC // STUDIO";

/**
 * Display-only: drives the free-shipping progress bar in the cart drawer.
 * Checkout does not charge or waive shipping yet; wire this into the order
 * total before advertising it as a guarantee.
 */
export const FREE_SHIPPING_THRESHOLD = 150;

export const formatPrice = (value: number) => `$${value.toFixed(2)}`;
