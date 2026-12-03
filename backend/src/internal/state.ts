// Whether this process owns the leader lock (helpers/SingleInstance.ts): the whatsapp container answers provider calls only after it does.
let leader = false;
export const setLeader = (value: boolean): void => { leader = value; };
export const isLeader = (): boolean => leader;
