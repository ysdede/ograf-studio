import { attach } from './cdp.mjs'; const [port, js] = process.argv.slice(2);
const tab = await attach(port, ':52'); console.log(JSON.stringify(await tab.ev(js)).slice(0, 4000)); process.exit(0);
