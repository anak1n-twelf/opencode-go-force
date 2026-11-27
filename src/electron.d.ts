// The one Electron API the main entry uses. The app provides Electron at runtime; its full typings are not a
// dependency of this plugin.
declare module "electron" {
  export const safeStorage: {
    isEncryptionAvailable(): boolean
    encryptString(plainText: string): Buffer
    decryptString(encrypted: Buffer): string
  }
}
