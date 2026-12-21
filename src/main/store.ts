import fs from 'node:fs'
import path from 'node:path'

/** Persistencia JSON atómica y sin dependencias: ideal para uso 100% offline. */
export class Store<T> {
  private readonly file: string
  private data: T | null = null

  constructor(file: string) {
    this.file = file
    try {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8')) as T
    } catch {
      this.data = null
    }
  }

  get(): T | null {
    return this.data
  }

  set(data: T): void {
    this.data = data
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmp, this.file)
  }
}
