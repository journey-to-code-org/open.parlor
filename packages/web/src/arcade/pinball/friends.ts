// Wizard Pinball's other players: friends on this device taking turns at the same controls, or
// computer players. Kept on this device.
const KEY = "cardroom:pinball:friends";

export function loadPinballFriends(): boolean {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
}

export function savePinballFriends(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "true" : "false");
  } catch {
    /* not remembered */
  }
}
