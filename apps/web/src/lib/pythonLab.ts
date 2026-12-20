// The runtime only runs in a disposable worker inside a sandboxed, opaque-origin document.
const workerMain = `
self.onmessage=async ({data})=>{
  let output='';
  function print(text){ if(output.length<12000)output+=String(text).slice(0,12000)+'\\n'; }
  try {
    const url=URL.createObjectURL(new Blob([data.wasm],{type:'application/wasm'}));
    const mp=await loadMicroPython({url,heapsize:2097152,stdout:print,stderr:print});
    mp.runPython(data.code);
    if(data.tests)mp.runPython(data.tests);
    self.postMessage({output,passed:Boolean(data.tests)});
  } catch(e) {self.postMessage({error:output+String(e)});}
};`;

export async function runPython(code: string, tests: string) {
  const [{ default: runtime }, { default: url }] = await Promise.all([
    import('@micropython/micropython-webassembly-pyscript/micropython.mjs?raw'),
    import('@micropython/micropython-webassembly-pyscript/micropython.wasm?url'),
  ]);
  // Chrome rejects module workers in an opaque-origin frame. Adapt the pinned
  // ESM wrapper for a classic worker without changing the document's permissions.
  const classic = runtime
    .replace('export default _createMicroPythonModule;export async', 'async')
    .replaceAll('import.meta.url', 'self.location.href');
  const response = await fetch(url);
  if (!response.ok) throw Error('Could not load Python runtime.');
  const wasm = await response.arrayBuffer();
  return new Promise<{ output: string; passed: boolean }>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Python sandbox';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.src = '/api/v1/python-lab';
    const timer = window.setTimeout(() => {
      cleanup();
      reject(Error('Runner unavailable. Check the local API.'));
    }, 10000);
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
    }
    function receive(e: MessageEvent) {
      if (e.source !== frame.contentWindow || e.origin !== 'null') return;
      cleanup();
      if (typeof e.data?.output === 'string') resolve({ output: e.data.output.slice(0, 12000), passed: e.data.passed === true });
      else reject(Error(String(e.data?.error ?? 'No result').slice(0, 12000)));
    }
    window.addEventListener('message', receive);
    frame.onload = () =>
      frame.contentWindow?.postMessage({ source: '(async()=>{' + classic + '\n' + workerMain + '})()', wasm, code, tests }, '*', [wasm]);
    document.body.appendChild(frame);
  });
}
