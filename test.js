const test = require('brittle')
const Hyperswarm = require('hyperswarm')
const HyperDHT = require('hyperdht')
const setupTestnet = require('hyperdht/testnet')
const tmpDir = require('test-tmp')
const Corestore = require('corestore')
const b4a = require('b4a')
const promClient = require('bare-prom-client')
const HypercoreInstrument = require('.')

const DEBUG = false

test('basic happy path', async (t) => {
  t.teardown(() => promClient.register.clear())
  const testnet = await setupTestnet()
  const { bootstrap } = testnet
  const swarm = new Hyperswarm({ bootstrap })
  const corestore = new Corestore(await tmpDir(t))

  const key = b4a.alloc(32)

  const client = new HypercoreInstrument({
    swarm,
    corestore,
    scraperPublicKey: key,
    prometheusAlias: 'alias',
    scraperSecret: key,
    prometheusServiceName: 'name',
    version: '1.0.0'
  })

  const txt = await promClient.register.metrics()
  t.ok(txt.includes('hypercore_version'), 'hypercore version metric')
  t.ok(txt.includes('udx_native_version'), 'udx_native_version')
  t.ok(txt.includes('dht_rpc_version'), 'dht_rpc_version')
  t.ok(txt.includes('hyperdht_version'), 'hyperdht_version')
  t.ok(txt.includes('hyperswarm_version'), 'hyperswarm_version')
  t.ok(txt.includes('corestore_version'), 'corestore_version')
  t.ok(txt.includes('hyperbee_version'), 'hyperbee_version')
  t.ok(txt.includes('hyperdb_version'), 'hyperdb_version')
  t.ok(txt.includes('rocksdb_native_version'), 'rocksdb_native_version')
  t.ok(txt.includes('hypercore_storage_version'), 'hypercore_storage_version')
  t.ok(txt.includes('process_pid', 'process pid included'))
  t.ok(txt.includes('package_version{version="1.0.0"}', 'package version included'))
  t.absent(txt.includes('autobase_version'), 'autobase not included if not available')
  t.absent(txt.includes('autobee_version'), 'autobee not included if not available')

  t.ok(txt.includes('corestore_tree_cache_hits 0'), 'hypercore version metric')
  t.ok(txt.includes('corestore_tree_cache_misses 0'), 'corestore_tree_cache_misses')
  t.ok(txt.includes('corestore_tree_cache_parallel 0'), 'corestore_tree_cache_parallel')
  t.ok(txt.includes('corestore_tree_cache_skips 0'), 'corestore_tree_cache_skips')
  t.ok(txt.includes('corestore_tree_cache_max_size'), 'corestore_tree_cache_max_size')
  t.ok(txt.includes('corestore_tree_cache_entries'), 'corestore_tree_cache_entries')

  if (DEBUG) console.log(txt)

  await client.close()
  await corestore.close()
  await testnet.destroy()
})

test('detailedDhtStats exports dht_requests_per_query buckets', async (t) => {
  t.teardown(() => promClient.register.clear())
  const testnet = await setupTestnet()
  const dht = new HyperDHT({ bootstrap: testnet.bootstrap })
  const key = b4a.alloc(32)

  const client = new HypercoreInstrument({
    dht,
    scraperPublicKey: key,
    prometheusAlias: 'alias',
    scraperSecret: key,
    prometheusServiceName: 'name',
    detailedDhtStats: true
  })

  await dht.lookup(b4a.alloc(32, 1)).finished()

  const txt = await promClient.register.metrics()
  t.ok(txt.includes('dht_requests_per_query_bucket'))

  await client.close()
  await dht.destroy()
  await testnet.destroy()
})
