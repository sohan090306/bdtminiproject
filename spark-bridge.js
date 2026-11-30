const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const readline = require('readline');

const SCALA_PROJECT_DIR = path.join(__dirname, 'weather-simulator-master');
const JAR_PATH = path.join(
  SCALA_PROJECT_DIR,
  'target',
  'scala-2.12',
  'WeatherSimulator-assembly-0.1-SNAPSHOT.jar'
);

function findJava21() {
  const candidates = [
    'C:\\Program Files\\Java\\jdk-21.0.12.1\\bin\\java.exe',
    process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'java.exe') : null,
    'java'
  ].filter(Boolean);

  for (const c of candidates) {
    if (c === 'java' || fs.existsSync(c)) return c;
  }
  return 'java';
}

class SparkBridge {
  constructor() {
    this.proc = null;
    this.ready = false;
    this.starting = false;
    this.queue = [];
    this.currentResolve = null;
    this.currentReject = null;
  }

  start() {
    if (this.starting || this.proc) return;
    if (!fs.existsSync(JAR_PATH)) {
      console.warn('[SparkBridge] Fat JAR not found at:', JAR_PATH);
      return;
    }

    this.starting = true;
    const javaExe = findJava21();
    const args = [
      '--add-opens=java.base/java.nio=ALL-UNNAMED',
      '--add-opens=java.base/sun.nio.ch=ALL-UNNAMED',
      '--add-opens=java.base/java.lang=ALL-UNNAMED',
      '--add-opens=java.base/java.util=ALL-UNNAMED',
      '--add-opens=java.base/java.lang.invoke=ALL-UNNAMED',
      '--add-opens=java.base/java.io=ALL-UNNAMED',
      '-Dio.netty.tryReflectionSetAccessible=true',
      '-jar',
      JAR_PATH,
      '--server'
    ];

    console.log('[SparkBridge] Starting Apache Spark 3.5.0 MLlib engine...');
    this.proc = spawn(javaExe, args, {
      cwd: SCALA_PROJECT_DIR,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const rl = readline.createInterface({ input: this.proc.stdout });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      if (trimmed === 'SPARK_READY') {
        this.ready = true;
        this.starting = false;
        console.log('[SparkBridge] Apache Spark MLlib Random Forest models ready!');
        this._drainQueue();
        return;
      }

      if (trimmed.startsWith('SparkML|') && this.currentResolve) {
        const res = this.currentResolve;
        this.currentResolve = null;
        this.currentReject = null;
        res(this._parseOutput(trimmed));
        this._drainQueue();
      } else if (trimmed.startsWith('ERROR|') && this.currentReject) {
        const rej = this.currentReject;
        this.currentResolve = null;
        this.currentReject = null;
        rej(new Error(trimmed));
        this._drainQueue();
      }
    });

    this.proc.stderr.on('data', (chunk) => {
      const msg = chunk.toString();
      if (msg.includes('Exception') || msg.includes('ERROR')) {
        console.error('[SparkBridge stderr]', msg.trim());
      }
    });

    this.proc.on('exit', (code) => {
      console.warn(`[SparkBridge] Spark process exited with code ${code}`);
      this.proc = null;
      this.ready = false;
      this.starting = false;
      if (this.currentReject) {
        this.currentReject(new Error('Spark process exited'));
        this.currentResolve = null;
        this.currentReject = null;
      }
      while (this.queue.length > 0) {
        const item = this.queue.shift();
        item.reject(new Error('Spark process exited'));
      }
    });
  }

  _parseOutput(line) {
    // SparkML|lat,lon,elev|ts|Condition|+Temp|Pressure|Humidity
    const parts = line.split('|');
    const temp = parseFloat(parts[4]);
    const pressure = parseFloat(parts[5]);
    const humidity = parseFloat(parts[6]);
    const condition = parts[3];
    const icon = condition === 'Rain' ? '🌧️' : condition === 'Snow' ? '❄️' : '☀️';

    return {
      source: 'Apache Spark 3.5.0 MLlib (Random Forest)',
      temperature: parseFloat(temp.toFixed(2)),
      tempFahrenheit: parseFloat(((temp * 9 / 5) + 32).toFixed(1)),
      feelsLike: parseFloat(temp.toFixed(2)),
      feelsLikeF: parseFloat(((temp * 9 / 5) + 32).toFixed(1)),
      humidity: parseFloat(humidity.toFixed(2)),
      pressure: parseFloat(pressure.toFixed(2)),
      windSpeed: 10,
      condition,
      conditionDesc: `${condition} (Spark MLlib)`,
      conditionIcon: icon,
      observedTime: parts[2],
      rawSparkOutput: line
    };
  }

  _drainQueue() {
    if (!this.ready || this.currentResolve || this.queue.length === 0) return;
    const next = this.queue.shift();
    this.currentResolve = next.resolve;
    this.currentReject = next.reject;
    this.proc.stdin.write(`${next.lat} ${next.lon} ${next.elev} ${next.ts}\n`);
  }

  predict(lat, lon, elev, timestampStr) {
    return new Promise((resolve, reject) => {
      if (!this.ready || !this.proc) {
        return reject(new Error('Spark engine is not ready yet'));
      }
      const ts = (timestampStr || new Date().toISOString()).replace(/\.\d{3}Z$/, '');
      const timer = setTimeout(() => {
        if (this.currentResolve === resolve) {
          this.currentResolve = null;
          this.currentReject = null;
          this._drainQueue();
        }
        reject(new Error('Spark prediction timed out'));
      }, 10000);

      this.queue.push({
        lat,
        lon,
        elev,
        ts,
        resolve: (val) => { clearTimeout(timer); resolve(val); },
        reject: (err) => { clearTimeout(timer); reject(err); }
      });
      this._drainQueue();
    });
  }

  stop() {
    if (this.proc) {
      try { this.proc.stdin.write('EXIT\n'); } catch (_) {}
      this.proc = null;
      this.ready = false;
    }
  }
}

module.exports = new SparkBridge();
