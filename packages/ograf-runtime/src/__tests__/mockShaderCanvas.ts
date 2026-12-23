import { vi } from 'vitest';

export function mockCanvas(
  options: { fragmentCompiles?: boolean; links?: boolean; framebufferComplete?: boolean } = {},
) {
  let contextLost = false;
  const loseContext = vi.fn();
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    MAX_VIEWPORT_DIMS: 0x0d3a,
    MAX_RENDERBUFFER_SIZE: 0x84e8,
    MAX_TEXTURE_SIZE: 0x0d33,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    TEXTURE2: 0x84c2,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    UNPACK_COLORSPACE_CONVERSION_WEBGL: 0x9243,
    NONE: 0,
    LINEAR: 0x2601,
    RGBA8: 0x8058,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901,
    FRAMEBUFFER: 0x8d40,
    READ_FRAMEBUFFER: 0x8ca8,
    DRAW_FRAMEBUFFER: 0x8ca9,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    SCISSOR_TEST: 0x0c11,
    DITHER: 0x0bd0,
    COLOR_BUFFER_BIT: 0x4000,
    TRIANGLES: 4,
    NO_ERROR: 0,
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911a,
    TIMEOUT_EXPIRED: 0x911b,
    CONDITION_SATISFIED: 0x911c,
    WAIT_FAILED: 0x911d,
    createShader: vi.fn((kind: number) => ({ kind })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(
      (shader: { kind: number }) => shader.kind !== 0x8b30 || options.fragmentCompiles !== false,
    ),
    getShaderInfoLog: vi.fn(() => 'ERROR: 0:4: invalid shader'),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({})),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => options.links !== false),
    getProgramInfoLog: vi.fn(() => 'Interface mismatch'),
    deleteProgram: vi.fn(),
    createVertexArray: vi.fn(() => ({})),
    deleteVertexArray: vi.fn(),
    createTexture: vi.fn(() => ({})),
    deleteTexture: vi.fn(),
    bindTexture: vi.fn(),
    activeTexture: vi.fn(),
    pixelStorei: vi.fn(),
    texImage2D: vi.fn(),
    texStorage2D: vi.fn(),
    texParameteri: vi.fn(),
    createFramebuffer: vi.fn(() => ({})),
    deleteFramebuffer: vi.fn(),
    bindFramebuffer: vi.fn(),
    framebufferTexture2D: vi.fn(),
    checkFramebufferStatus: vi.fn(() => (options.framebufferComplete === false ? 0x8cd6 : 0x8cd5)),
    blitFramebuffer: vi.fn(),
    getUniformLocation: vi.fn((_program: unknown, name: string) => ({ name })),
    getParameter: vi.fn((parameter: number) =>
      parameter === 0x0d3a ? new Int32Array([4096, 4096]) : 4096,
    ),
    disable: vi.fn(),
    isContextLost: vi.fn(() => contextLost),
    viewport: vi.fn(),
    useProgram: vi.fn(),
    bindVertexArray: vi.fn(),
    uniform1f: vi.fn(),
    uniform1i: vi.fn(),
    uniform2fv: vi.fn(),
    uniform3fv: vi.fn(),
    uniform4fv: vi.fn(),
    uniform3f: vi.fn(),
    clearColor: vi.fn(),
    clear: vi.fn(),
    drawArrays: vi.fn(),
    finish: vi.fn(),
    fenceSync: vi.fn(() => ({})),
    flush: vi.fn(),
    clientWaitSync: vi.fn(() => 0x911a),
    deleteSync: vi.fn(),
    getError: vi.fn(() => 0),
    getExtension: vi.fn(() => ({ loseContext })),
  };
  const canvas = Object.assign(new EventTarget(), {
    width: 0,
    height: 0,
    dataset: {},
    style: {},
    ownerDocument: {
      createElement: (tag: string) => {
        if (tag !== 'img') throw new Error(`Unexpected element: ${tag}`);
        let source = '';
        const image = {
          complete: false,
          naturalWidth: 0,
          naturalHeight: 0,
          decoding: 'auto',
          onload: null as (() => void) | null,
          onerror: null as (() => void) | null,
          get src() {
            return source;
          },
          set src(value: string) {
            source = value;
            image.complete = true;
            image.naturalWidth = 64;
            image.naturalHeight = 32;
            queueMicrotask(() => image.onload?.());
          },
        };
        return image;
      },
    },
    getAttribute: () => null,
    getContext: vi.fn(() => gl),
  }) as unknown as HTMLCanvasElement;
  return {
    canvas,
    gl,
    loseContext,
    setContextLost(value: boolean) {
      contextLost = value;
    },
  };
}
