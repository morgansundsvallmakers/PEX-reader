import { loadPyodide } from "./runtime/pyodide/pyodide.mjs";

const PYODIDE_BASE = "./runtime/pyodide/";

let pyodide = null;
let exporter = null;
let currentInput = "/tmp/input.db";
let currentOutput = "/tmp/output.xlsx";

function send(type, payload = {}) {
  postMessage({ type, ...payload });
}

async function fetchBinary(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Kunde inte hämta ${url}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function init() {
  try {
    send("log", { message: "Laddar lokal Pyodide-runtime…" });
    const indexURL = new URL(PYODIDE_BASE, self.location.href).href;
    pyodide = await loadPyodide({ indexURL });

    send("log", { message: "Laddar lokala Python-paket…" });
    pyodide.FS.mkdirTree("/lib/site-packages");
    const packageArchive = await fetchBinary("./runtime/python-packages.zip");
    pyodide.unpackArchive(packageArchive, "zip", { extractDir: "/lib/site-packages" });
    pyodide.runPython('import sys\nsys.path.insert(0, "/lib/site-packages")');

    const exporterSource = await fetch("./reader.py", { cache: "no-store" }).then(r => {
      if (!r.ok) throw new Error(`Kunde inte läsa reader.py: ${r.status}`);
      return r.text();
    });
    pyodide.FS.writeFile("/lib/reader.py", exporterSource, { encoding: "utf8" });
    pyodide.runPython('sys.path.insert(0, "/lib")');
    exporter = pyodide.pyimport("reader");

    pyodide.globals.set("progress_callback", (index, total, table, rows) => {
      const percent = total ? Math.min(97, Math.round((index / total) * 97)) : 0;
      send("progress", { index, total, table, rows, percent });
    });

    send("ready");
  } catch (error) {
    send("fatal", { message: String(error?.stack || error) });
  }
}


onmessage = async ({data}) => {
  try {
    if(data.type==="file"){
      const ext=data.name.slice(data.name.lastIndexOf(".")).toLowerCase();
      if(![".zip",".sqlite",".sqlite3",".db3"].includes(ext)) throw Error("Äldre MDB stöds ännu inte.");
      try {
        pyodide.FS.writeFile("/tmp/reader-input",new Uint8Array(data.buffer));
        const result=JSON.parse(exporter.read_backup("/tmp/reader-input",ext));
        send("loaded",{result});
      } finally {
        for(const p of ["/tmp/reader-input","/tmp/reader.sqlite"]) try{pyodide.FS.unlink(p)}catch{}
      }
    } else if(data.type==="export"){
      exporter.export_selection(JSON.stringify(data.payload));
      const bytes=pyodide.FS.readFile("/tmp/reader.xlsx");
      pyodide.FS.unlink("/tmp/reader.xlsx");
      send("exported",{buffer:bytes.buffer});
    }
  } catch(error){send("error",{message:String(error.message||error)})}
};
init();
