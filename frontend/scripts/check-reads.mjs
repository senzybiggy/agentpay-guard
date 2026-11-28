/**
 * Live read verification against the deployed Guard contract on Testnet.
 * Uses ONLY simulation / ledger-entry / event reads — no transactions.
 * Run: npm run check:reads
 */
import { rpc, Contract, TransactionBuilder, Networks, scValToNative, nativeToScVal, xdr, Address } from '@stellar/stellar-sdk';

const RPC = 'https://soroban-testnet.stellar.org';
const CONTRACT_ID = 'CAK3WXSMIVH7X6BSOJ2DUOSL5INU2BLNBRSW3PHMSBGXHWNYXBYBH5S2';
const OWNER = 'GAXRQYSYWFGHEUMPM22MUQUJEHKJGWNWC5NQF522DE6E3NVA4MGSUYQT';
const DEPLOY_LEDGER = 5968902;
const J = (v) => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x.toString() + 'n' : x));

const server = new rpc.Server(RPC);
const contract = new Contract(CONTRACT_ID);
const account = await server.getAccount(OWNER);

async function call(fn, ...args) {
  const tx = new TransactionBuilder(account, { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(contract.call(fn, ...args)).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error}`);
  return scValToNative(sim.result.retval);
}

console.log('get_policy    =>', J(await call('get_policy')));
const count = Number(await call('request_count'));
console.log('request_count =>', count, '(existing requests; ids are 1..count)');
console.log('spent_today   =>', J(await call('spent_today')));
for (let id = 1; id <= count; id++) {
  console.log(`get_request ${id} =>`, J(await call('get_request', nativeToScVal(id, { type: 'u64' }))));
}

// Owner / Agent from instance storage
const instanceKey = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
  contract: Address.fromString(CONTRACT_ID).toScAddress(),
  key: xdr.ScVal.scvLedgerKeyContractInstance(),
  durability: xdr.ContractDataDurability.persistent,
}));
const entries = await server.getLedgerEntries(instanceKey);
const storage = entries.entries[0].val.contractData.val.instance.storage ?? [];
for (const s of storage) {
  const k = scValToNative(s.key);
  if (k[0] === 'Owner' || k[0] === 'Agent') console.log(`instance ${k[0]} =>`, scValToNative(s.val));
}

// Allowlist from events
const allowed = new Set();
const ev = await server.getEvents({ startLedger: DEPLOY_LEDGER, filters: [{ type: 'contract', contractIds: [CONTRACT_ID] }], limit: 100 });
for (const e of ev.events) {
  const name = scValToNative(e.topic[0]);
  if (name === 'recipient_added') allowed.add(scValToNative(e.topic[1]));
  if (name === 'recipient_removed') allowed.delete(scValToNative(e.topic[1]));
}
console.log('allowlist     =>', [...allowed]);
console.log('is_allowed(first) =>', allowed.size ? J(await call('is_allowed', new Address([...allowed][0]).toScVal())) : 'n/a');
console.log('ALL READS OK');
