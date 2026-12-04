// GPU-tier auto preset for first-time desktop visitors (no saved tw_q). Conservative: only clearly weak
// GPUs are moved off High, and an explicit choice in the menu (saved tw_q) or ?q= always wins.
export function detectGpuTier(renderer) {
  let name = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
  } catch { /* ignore */ }
  const s = name.toLowerCase();
  let tier = 'high';
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(s)) tier = 'low';
  else if (/intel/.test(s) && !/arc/.test(s)) tier = 'medium'; // Intel HD / UHD / Iris integrated
  else if (/mali|adreno|powervr/.test(s)) tier = 'medium';
  const cores = navigator.hardwareConcurrency || 8;
  const mem = navigator.deviceMemory || 8;
  if (tier === 'high' && (cores <= 2 || mem <= 2)) tier = 'medium';
  return { tier, renderer: name };
}
