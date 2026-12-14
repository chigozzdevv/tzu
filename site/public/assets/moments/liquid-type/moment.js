let uid = 0;
export default function (root, opts, lib) {
  const type = root.matches('h1, h2, .mo-lt__type') ? root : root.querySelector('.mo-lt__type, h1, h2');
  if (!type) return {};
  root.classList.add('mo-lt');
  if (lib.reduced() || lib.coarse() || typeof SVGFEDisplacementMapElement === 'undefined') return {};
  const strength = lib.clamp(+opts.strength || 1, 0.3, 1.6), reach = lib.clamp(+opts.radius || 0.3, 0.1, 0.6);
  const ns = 'http://www.w3.org/2000/svg';
  const id = `mo-lt-${++uid}`;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;pointer-events:none';
  svg.innerHTML = `<filter id="${id}" x="-5%" y="-20%" width="110%" height="140%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.013" numOctaves="1" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>`;
  document.body.append(svg);
  const turb = svg.querySelector('feTurbulence'), disp = svg.querySelector('feDisplacementMap');
  let energy = 0, raf = 0, on = false, lastX = 0, lastY = 0, hasLast = false, t0 = 0, px = 0.5, w = 1, h = 1;
  const apply = () => {
    const sc = Math.min(44, energy) * strength;
    if (sc < 0.6) { if (on) { type.style.filter = ''; on = false; } return false; }
    disp.setAttribute('scale', sc.toFixed(1));
    const dx = 0.006 + (px - 0.5) * 0.002, dy = 0.013 + Math.sin(t0 / 700) * 0.003;
    turb.setAttribute('baseFrequency', `${dx.toFixed(4)} ${dy.toFixed(4)}`);
    if (!on) { type.style.filter = `url(#${id})`; on = true; }
    return true;
  };
  const tick = now => {
    raf = 0;
    t0 = now;
    energy *= 0.93;
    if (apply()) raf = requestAnimationFrame(tick);
    else energy = 0;
  };
  const move = e => {
    const r = type.getBoundingClientRect();
    w = r.width; h = r.height;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const inside = x > -w * 0.04 && x < w * 1.04 && y > -h * 0.2 && y < h * 1.2;
    if (!inside) { hasLast = false; return; }
    px = lib.clamp(x / w);
    if (hasLast) {
      const v = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      energy = Math.min(44, energy + Math.min(9, v * 0.3) * (0.5 + reach));
    }
    lastX = e.clientX; lastY = e.clientY; hasLast = true;
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const leave = () => { hasLast = false; };
  root.addEventListener('pointermove', move, { passive: true });
  root.addEventListener('pointerleave', leave);
  return { destroy() { root.removeEventListener('pointermove', move); root.removeEventListener('pointerleave', leave); if (raf) cancelAnimationFrame(raf); type.style.filter = ''; svg.remove(); } };
}
