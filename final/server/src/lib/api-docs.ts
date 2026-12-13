import type { RequestHandler, Router } from 'express';

// Replaces the old springdoc /v3/api-docs + /swagger-ui.html without a new dependency:
// the OpenAPI document is built from the real Express routers, so it can never drift from the code.

export type Mount = { base: string; router: Router; tag: string };

// Express 4 does not export types for its router internals, so we describe the parts we read.
type RoleTagged = RequestHandler & { roles?: string[] };
type RouteLayer = { handle: RoleTagged };
type Layer = {
  handle: RoleTagged;
  route?: { path: string | string[]; methods: Record<string, boolean>; stack: RouteLayer[] };
};

type Operation = { tags: string[]; summary: string; security?: { bearerAuth: [] }[]; 'x-roles'?: string[]; responses: Record<string, { description: string }> };

const toOpenApiPath = (p: string) => p.replace(/:(\w+)/g, '{$1}').replace(/\/$/, '') || '/';

const rolesOf = (handles: RoleTagged[]): string[] | null => {
  const tagged = handles.filter((h) => Array.isArray(h.roles));
  if (tagged.length === 0) return null;
  // The innermost check wins (a route-level guard narrows a router-level one).
  return tagged[tagged.length - 1].roles ?? [];
};

export function buildOpenApi(mounts: Mount[], publicPaths: Record<string, string[]> = {}) {
  const paths: Record<string, Record<string, Operation>> = {};
  const add = (path: string, method: string, op: Operation) => {
    paths[path] = { ...(paths[path] ?? {}), [method]: op };
  };

  for (const { base, router, tag } of mounts) {
    const routerGuards: RoleTagged[] = [];
    for (const layer of router.stack as unknown as Layer[]) {
      if (!layer.route) {
        if (Array.isArray(layer.handle.roles)) routerGuards.push(layer.handle);
        continue;
      }
      const roles = rolesOf([...routerGuards, ...layer.route.stack.map((l) => l.handle)]);
      const routePaths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const rp of routePaths) {
        const full = toOpenApiPath(`${base}${rp === '/' ? '' : rp}`);
        for (const method of Object.keys(layer.route.methods)) {
          const op: Operation = {
            tags: [tag],
            summary: `${method.toUpperCase()} ${full}`,
            responses: { '200': { description: 'OK – { success, message, data, timestamp }' } },
          };
          if (roles) {
            op.security = [{ bearerAuth: [] }];
            op['x-roles'] = roles.length ? roles : ['ANY_SIGNED_IN'];
            op.summary += roles.length ? ` (${roles.join(', ')})` : ' (đã đăng nhập)';
            op.responses['401'] = { description: 'Chưa đăng nhập' };
            if (roles.length) op.responses['403'] = { description: 'Sai vai trò' };
          } else {
            op.summary += ' (công khai)';
          }
          add(full, method, op);
        }
      }
    }
  }
  for (const [path, methods] of Object.entries(publicPaths)) {
    for (const m of methods) add(path, m, { tags: ['System'], summary: `${m.toUpperCase()} ${path} (công khai)`, responses: { '200': { description: 'OK' } } });
  }

  return {
    openapi: '3.0.3',
    info: { title: 'ROMS API (Express port)', version: '1.0.0', description: 'Restaurant Ordering Management System – sinh tự động từ router Express.' },
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
  };
}

/** Small self-contained HTML page (no CDN, no inline user data) that lists the endpoints from /v3/api-docs. */
export const API_DOCS_HTML = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ROMS API docs</title>
<style>
body{font-family:Inter,Arial,sans-serif;margin:0;padding:16px;background:#fff8f6;color:#1f1b1a}
h1{font-size:1.4rem;margin:0 0 4px}p{margin:0 0 16px;color:#56423d}
input{width:100%;max-width:480px;padding:8px;border:1px solid #89726b;border-radius:8px;margin-bottom:16px;font:inherit}
input:focus{outline:3px solid #9d4124}
h2{font-size:1.05rem;margin:20px 0 8px;color:#9d4124}
table{border-collapse:collapse;width:100%;font-size:.9rem}td{border-bottom:1px solid #eae0de;padding:6px 8px;vertical-align:top;word-break:break-word}
.m{font-weight:700;width:70px}.r{color:#56423d}
</style></head><body>
<h1>ROMS API</h1><p>Danh sách endpoint sinh tự động từ server. JSON gốc: <a href="/v3/api-docs">/v3/api-docs</a></p>
<label for="q">Lọc endpoint</label><br><input id="q" type="search" placeholder="vd: /api/kitchen">
<div id="out">Đang tải…</div>
<script>
const out=document.getElementById('out');
fetch('/v3/api-docs').then(r=>r.json()).then(doc=>{
  const groups={};
  for(const [p,ms] of Object.entries(doc.paths)) for(const [m,op] of Object.entries(ms)) (groups[op.tags[0]]=groups[op.tags[0]]||[]).push([m,p,op]);
  const render=(q)=>{
    out.textContent='';
    for(const [tag,rows] of Object.entries(groups)){
      const f=rows.filter(([m,p])=>!q||(m+' '+p).toLowerCase().includes(q));
      if(!f.length) continue;
      const h=document.createElement('h2');h.textContent=tag;out.appendChild(h);
      const t=document.createElement('table');
      for(const [m,p,op] of f){
        const tr=t.insertRow();
        const a=tr.insertCell();a.className='m';a.textContent=m.toUpperCase();
        tr.insertCell().textContent=p;
        const c=tr.insertCell();c.className='r';c.textContent=op['x-roles']?op['x-roles'].join(', '):'công khai';
      }
      out.appendChild(t);
    }
  };
  render('');
  document.getElementById('q').addEventListener('input',e=>render(e.target.value.trim().toLowerCase()));
}).catch(()=>{out.textContent='Không tải được /v3/api-docs';});
</script></body></html>`;
