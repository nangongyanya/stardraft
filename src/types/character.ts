export interface Relationship {
  name: string
  relation: string
}

export interface Character {
  id: number | null
  name: string
  gender: string
  age: number | null
  appearance: string
  personality: string
  background: string
  currentSituation: string
  relationships: Relationship[]
  promptTemplate: string
  bookId?: number
  created_at?: string
  updated_at?: string
}

export interface SaveResult {
  character: Character
  isNew: boolean
}