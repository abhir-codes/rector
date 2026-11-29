// Words that differ between Windows and macOS.
export interface Words {
  computer: string
  cursor: string
  tray: string
}

export function words(platform: string | undefined): Words {
  return platform === 'darwin'
    ? { computer: 'Mac', cursor: 'pointer', tray: 'menu bar' }
    : { computer: 'PC', cursor: 'cursor', tray: 'tray' }
}
