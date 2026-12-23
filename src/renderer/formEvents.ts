export function controlValue(event: Event): string {
  const control = event.currentTarget;
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement ||
      control instanceof HTMLSelectElement) return control.value;
  throw new TypeError('Expected a form control');
}

export function checkboxValue(event: Event): boolean {
  const control = event.currentTarget;
  if (control instanceof HTMLInputElement && control.type === 'checkbox') return control.checked;
  throw new TypeError('Expected a checkbox');
}
