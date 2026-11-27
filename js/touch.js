/**
 * Frontier Industries — touch controls for phones and tablets.
 *
 * The desktop build is keyboard and mouse; a phone has neither. This module adds
 * the smallest control set that can actually fly the ship, walk the station and
 * work the menus:
 *
 *   left thumb   a stick: up/down is throttle, left/right is strafe
 *   any drag     look (pitch and yaw), on the canvas and not on a control
 *   MINE         hold to fire the laser, tap to use a console on foot
 *   BOOST/LIFT   hold
 *   DOCK/VIEW/MENU  tap
 *
 * Menus are made tappable in UI.bindPointer (pointerdown selects and confirms),
 * so this module only has to handle the world, not the lists.
 */

const STICK_RADIUS = 52;
const DEAD_ZONE = 6;

export function bindTouch(game) {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const touch =
    'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0 || coarse;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  // A touchscreen laptop reports both; if there is a real mouse, keep the
  // keyboard mapping and leave the overlay hidden — until the screen is actually
  // touched, which is what a tablet with a trackpad does.
  if (!touch || (fine && !coarse)) {
    document.addEventListener('touchstart', () => bindTouch(game), { once: true, passive: true });
    return false;
  }

  document.body.classList.add('touch');

  const root = document.getElementById('touch');
  const stick = document.getElementById('stick');
  const knob = document.getElementById('stick-knob');
  if (!root || !stick || !knob) return false;

  const t = (game.touch = { throttle: 0, strafe: 0, lift: 0, boost: false });
  let stickId = null;
  let lookId = null;
  let lookX = 0;
  let lookY = 0;
  let shownFor = null;

  const apply = () => game.refreshInput();

  // ---- stick ---------------------------------------------------------------
  const stickVector = (event) => {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const len = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(len, STICK_RADIUS);
    dx = (dx / len) * clamped;
    dy = (dy / len) * clamped;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    if (clamped < DEAD_ZONE) return { x: 0, y: 0 };
    // Screen up is negative Y, and up means "forward", so invert.
    return { x: dx / STICK_RADIUS, y: -dy / STICK_RADIUS };
  };

  const stickStart = (event) => {
    if (stickId !== null) return;
    stickId = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    const v = stickVector(event);
    t.strafe = v.x;
    t.throttle = v.y;
    apply();
    event.preventDefault();
  };
  const stickMove = (event) => {
    if (event.pointerId !== stickId) return;
    const v = stickVector(event);
    t.strafe = v.x;
    t.throttle = v.y;
    apply();
    event.preventDefault();
  };
  const stickEnd = (event) => {
    if (event.pointerId !== stickId) return;
    stickId = null;
    t.strafe = 0;
    t.throttle = 0;
    knob.style.transform = 'translate(0px, 0px)';
    apply();
  };
  stick.addEventListener('pointerdown', stickStart);
  stick.addEventListener('pointermove', stickMove);
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);

  // ---- look ---------------------------------------------------------------
  // Drag anywhere that is not a control. It has to be the canvas rather than
  // window so the menu lists keep their taps.
  const lookStart = (event) => {
    if (game.ui.page || game.mode === 'menu' || game.mode === 'build') return;
    if (lookId !== null) return;
    lookId = event.pointerId;
    lookX = event.clientX;
    lookY = event.clientY;
    event.preventDefault();
  };
  const lookMove = (event) => {
    if (event.pointerId !== lookId) return;
    const dx = event.clientX - lookX;
    const dy = event.clientY - lookY;
    lookX = event.clientX;
    lookY = event.clientY;
    // A thumb is coarser than a mouse: one comfortable swipe across the screen
    // should be about a half turn, so the delta is scaled up well past 1:1.
    const sensitivity = 12;
    if (game.mode === 'flight') {
      game.ship.mouseDelta.x += dx * sensitivity;
      game.ship.mouseDelta.y += dy * sensitivity;
    } else if (game.mode === 'station') {
      game.foot.addLook(dx * sensitivity, dy * sensitivity);
    }
    event.preventDefault();
  };
  const lookEnd = (event) => {
    if (event.pointerId !== lookId) return;
    lookId = null;
  };
  const canvas = game.canvas;
  canvas.addEventListener('pointerdown', lookStart);
  canvas.addEventListener('pointermove', lookMove);
  canvas.addEventListener('pointerup', lookEnd);
  canvas.addEventListener('pointercancel', lookEnd);

  // ---- buttons -------------------------------------------------------------
  // data-hold buttons set a flag while pressed; data-act buttons fire once.
  root.querySelectorAll('button[data-act]').forEach((button) => {
    const name = button.dataset.act;
    const down = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (game.ui.page) return;
      button.classList.add('down');
      if (name === 'fire') {
        if (game.mode === 'station') {
          game.interact();
          return;
        }
        game.input.mining = true;
      } else if (name === 'boost') {
        t.boost = true;
        apply();
      } else if (name === 'liftUp') {
        t.lift = 1;
        apply();
      } else if (name === 'liftDown') {
        t.lift = -1;
        apply();
      } else if (name === 'dock') {
        if (game.mode === 'station') game.undock('Returned to the ship.');
        else game.tryDock();
      } else if (name === 'view') {
        if (game.mode === 'station') game.foot.lookAtCamera();
        else game.ship.toggleCamera();
      } else if (name === 'menu') {
        game.openContextMenu();
      }
    };
    const up = (event) => {
      button.classList.remove('down');
      if (name === 'fire') {
        game.input.mining = false;
      } else if (name === 'boost') {
        t.boost = false;
        apply();
      } else if (name === 'liftUp' || name === 'liftDown') {
        t.lift = 0;
        apply();
      }
      if (event) event.preventDefault();
    };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('pointerleave', up);
    // iOS fires a click after a long press; the pointer handlers above do the
    // work, so stop the duplicate.
    button.addEventListener('click', (event) => event.preventDefault());
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  });

  // ---- show the right controls for the mode --------------------------------
  game.touchSync = () => {
    const key = `${game.mode}|${game.ui.page || ''}`;
    if (key === shownFor) return;
    shownFor = key;
    const playing = !game.ui.page && (game.mode === 'flight' || game.mode === 'station' || game.mode === 'build');
    root.classList.toggle('hidden', !playing);
    const station = game.mode === 'station';
    root.classList.toggle('on-foot', station);
    document.body.classList.toggle('on-foot', station);
    const fire = root.querySelector('[data-act="fire"]');
    const dock = root.querySelector('[data-act="dock"]');
    if (fire) fire.textContent = station ? 'USE' : 'MINE';
    if (dock) dock.textContent = station ? 'SHIP' : 'DOCK';
    // The stick flies the ship and walks the pilot: same two axes either way.
    const hint = document.getElementById('pointer-hint');
    if (hint) hint.classList.add('hidden');
  };
  game.touchSync();

  // Release everything if the page loses focus mid-press.
  window.addEventListener('blur', () => {
    t.throttle = 0;
    t.strafe = 0;
    t.lift = 0;
    t.boost = false;
    game.input.mining = false;
    knob.style.transform = 'translate(0px, 0px)';
    apply();
  });

  game.touchActive = true;
  return true;
}
