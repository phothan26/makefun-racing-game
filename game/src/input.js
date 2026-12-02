// input.js — keyboard and mouse, kept in one place so the game loop and
// the on-screen buttons read the same state. Keys are tracked by their
// physical code, so WASD and the arrows both work, and the page never
// scrolls when the player drives.

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'handbrake',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  Enter: 'confirm',
};

export function createInput(canvas) {
  const held = new Set();
  // Keys pressed since the last read: P, M and R act on the press, not the hold.
  const pressed = new Set();
  let pointer = { x: 0, y: 0, clicked: false };

  function onKeyDown(event) {
    const action = KEYMAP[event.code];
    if (!action) return;
    event.preventDefault();
    if (!held.has(action)) pressed.add(action);
    held.add(action);
  }

  function onKeyUp(event) {
    const action = KEYMAP[event.code];
    if (!action) return;
    held.delete(action);
  }

  function onPointerDown(event) {
    const rect = canvas.getBoundingClientRect();
    pointer = {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
      clicked: true,
    };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    // The driving state right now: which of up/down/left/right/handbrake
    // are held, as a plain object the physics step reads.
    drive() {
      return {
        up: held.has('up'),
        down: held.has('down'),
        left: held.has('left'),
        right: held.has('right'),
        handbrake: held.has('handbrake'),
      };
    },
    // True once for each press of the named action since the last call.
    wasPressed(action) {
      return pressed.has(action);
    },
    // The last pointer click in canvas pixels, or null when there was none.
    takeClick() {
      if (!pointer.clicked) return null;
      const click = { x: pointer.x, y: pointer.y };
      pointer.clicked = false;
      return click;
    },
    // Clear the press set at the end of each frame.
    endFrame() {
      pressed.clear();
    },
  };
}
