/** The command palette shortcut as the user's keyboard shows it: ⌘K on Apple devices, else Ctrl K. */
export function shortcutLabel(userAgent: string): string {
  return /Mac|iPhone|iPad|iPod/.test(userAgent) ? '⌘K' : 'Ctrl K';
}
