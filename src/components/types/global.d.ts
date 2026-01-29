export interface ElectronAPI {
  getBooks: () => Promise<any[]>
  createBook: (book: any) => Promise<number>
  updateBook: (id: number, book: any) => Promise<boolean>
  deleteBook: (id: number) => Promise<boolean>

  getOutlineByBookId: (id: number) => Promise<any>

  createCharacter: (character: any) => Promise<number>
  updateCharacter: (id: number, character: any) => Promise<boolean>
  deleteCharacter: (id: number) => Promise<number>
  getCharactersByBookId: (id: number) => Promise<any>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}