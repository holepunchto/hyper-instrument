const process = require('process')
const HyperswarmStats = require('hyperswarm-stats')
const HypercoreStats = require('hypercore-stats')
const HyperDhtStats = require('hyperdht-stats')
const DhtPromClient = require('hyperdht-prometheus-client')
const ReadyResource = require('ready-resource')
const promClient = require('bare-prom-client')

class HyperInstrumentation extends ReadyResource {
  constructor({
    swarm,
    corestore,
    dht,
    scraperPublicKey,
    scraperSecret,
    prometheusAlias,
    prometheusServiceName,
    moduleVersions = null,
    version = null,
    detailedDhtStats = false
  }) {
    super()

    if (swarm && dht) throw new Error('Exactly 1 of dht or swarm should be specified')
    if (detailedDhtStats && !dht) throw new Error('detailedDhtStats requires dht')
    if (swarm) dht = swarm.dht
    if (!moduleVersions) {
      moduleVersions = [
        'udx-native',
        'dht-rpc',
        'hyperdht',
        'hyperswarm',
        'hypercore',
        'corestore',
        'hyperbee',
        'autobase',
        'hyperdb',
        'autobee',
        'hypercore-storage',
        'rocksdb-native'
      ]
    }

    promClient.collectDefaultMetrics()
    if (version) registerPackageVersion(version)

    registerModuleVersions(moduleVersions)
    registerProcessId()
    maybeRegisterPm2Name()

    this.swarmStats = null
    this.dhtStats = null
    if (swarm) {
      this.swarmStats = new HyperswarmStats(swarm)
      this.swarmStats.registerPrometheusMetrics(promClient)
    } else {
      this.dhtStats = new HyperDhtStats(dht)
      this.dhtStats.registerPrometheusMetrics(promClient, { includeDetailed: detailedDhtStats })
    }

    this.hypercoreStats = null
    if (corestore) {
      this.hypercoreStats = HypercoreStats.fromCorestore(corestore)
      this.hypercoreStats.registerPrometheusMetrics(promClient)

      // TODO: these corestore-level stats should be defined in hypecore-stats
      registerExtraCorestoreStats(corestore)
    }

    this.dhtPromClient = new DhtPromClient(
      dht,
      promClient,
      scraperPublicKey,
      prometheusAlias,
      scraperSecret,
      prometheusServiceName
    )
  }

  get promClient() {
    return this.dhtPromClient.promClient
  }

  async _open() {
    await this.dhtPromClient.ready()
  }

  async _close() {
    await this.dhtPromClient.close()
  }

  registerLogger(logger = console) {
    this.dhtPromClient.registerLogger(logger)
    if (this.hypercoreStats) {
      this.hypercoreStats.on('internal-error', (e) => {
        console.warn(`Hypercore stats internal error: ${e.stack}`)
      })
    }
  }
}

function registerPackageVersion(version) {
  // Gauges expect a number, so we set the version as label instead
  return new promClient.Gauge({
    name: 'package_version',
    help: 'Package version in config.json',
    labelNames: ['version'],
    collect() {
      this.labels(version).set(1)
    }
  })
}

function registerModuleVersions(names) {
  for (const name of names) {
    const v = getModuleVersion(name)
    if (!v) continue // dependency not found or version can't be extracted

    const normName = name.replace('@', '').replaceAll('/', '_').replaceAll('-', '_')
    new promClient.Gauge({
      name: `${normName}_version`,
      help: `${name} version`,
      labelNames: [`${normName}_version`],
      collect() {
        this.labels(v).set(1)
      }
    })
  }
}

function getModuleVersion(name) {
  try {
    return require(`${name}/package`).version
  } catch {}
  try {
    return require(`${name}/package.json`).version
  } catch {}

  return null
}

function registerProcessId() {
  return new promClient.Gauge({
    name: 'process_pid',
    help: 'Process id on the operating system',
    collect() {
      this.set(process.pid)
    }
  })
}

function maybeRegisterPm2Name() {
  if (!process.env.name) return

  new promClient.Gauge({
    name: 'pm2_name',
    help: 'name of the pm2 process',
    labelNames: ['pm2_name'],
    collect() {
      this.labels(process.env.name).set(1)
    }
  })
}

function registerExtraCorestoreStats(corestore) {
  if (!corestore.storage.stats?.treeCache) return

  new promClient.Gauge({
    name: 'corestore_tree_cache_hits',
    help: 'cache hits in the hypercore storage tree-node cache',
    collect() {
      this.set(corestore.storage.stats.treeCache.hits)
    }
  })
  new promClient.Gauge({
    name: 'corestore_tree_cache_misses',
    help: 'cache misses in the hypercore storage tree-node cache',
    collect() {
      this.set(corestore.storage.stats.treeCache.misses)
    }
  })
  new promClient.Gauge({
    name: 'corestore_tree_cache_parallel',
    help: 'parallel cache hits in the hypercore storage tree-node cache',
    collect() {
      this.set(corestore.storage.stats.treeCache.parallel)
    }
  })
  new promClient.Gauge({
    name: 'corestore_tree_cache_skips',
    help: 'cache skips in the hypercore storage tree-node cache',
    collect() {
      this.set(corestore.storage.stats.treeCache.skips)
    }
  })

  new promClient.Gauge({
    name: 'corestore_tree_cache_max_size',
    help: 'max size of the hypercore storage tree-node cache',
    collect() {
      this.set(corestore.storage.treeCache.maxSize)
    }
  })
  new promClient.Gauge({
    name: 'corestore_tree_cache_entries',
    help: 'number of current entries in the the hypercore storage tree-node cache',
    collect() {
      this.set(corestore.storage.treeCache.size || 0) // only defined in xache 1.3.0 and higher
    }
  })
}

module.exports = HyperInstrumentation
