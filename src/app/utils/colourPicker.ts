/** Opens the system colour picker of an `<input type="color">`, as a click on it would. */
export function openColourPicker(input: HTMLInputElement): void {
  if (typeof input.showPicker === 'function') {
    try {
      input.showPicker();
      return;
    } catch {
      // A picker that may not open from here (no user gesture) falls back to a click.
    }
  }
  input.click();
}
