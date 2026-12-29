// Feature flags. Flip a flag to true to re-enable a temporarily hidden feature.
// STORE_ENABLED controls the child Store (nav tile + spending-jar link) and the
// parent Shopping List + Purchases entry points. Set to true to bring them back.
export const STORE_ENABLED = false;

// My Garden is for Grades 1-5; Stocks (nav tile, Investing jar, summaries) are for Grades 6-12.
export const hasGarden = (grade) => grade >= 1 && grade <= 5;
export const hasStocks = (grade) => grade >= 6 && grade <= 12;

// LENDING_ENABLED controls the "Lending" nav tile/banner (child) and the parent
// dashboard's lending summary. Set to true to bring it back.
export const LENDING_ENABLED = false;
