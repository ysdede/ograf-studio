window.__gl={made:0,lost:0,restored:0}; const o=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(t,...a){const c=o.call(this,t,...a); if(c&&t==='webgl2'&&!this.__c){this.__c=1;window.__gl.made++;this.addEventListener('webglcontextlost',()=>window.__gl.lost++);this.addEventListener('webglcontextrestored',()=>window.__gl.restored++);} return c;};
