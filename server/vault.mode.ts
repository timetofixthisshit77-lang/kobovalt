// Partition key stored on every money row. It is internal and never sent to
// clients. Existing balances are filed under this value, so changing it needs a
// data migration or those balances disappear from accounts.
export type RecordMode = "sandbox" | "live";
export const recordMode: RecordMode = "sandbox";
