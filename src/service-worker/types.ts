export interface BuildFile {
  /** Below the address of the app. Empty for the page itself. */
  path: string
  integrity: string
}

/** One version of the app. */
export interface Build {
  version: string
  /** Where the files are that have a hash in their name: what is there under one name never changes. */
  assets: string
  files: readonly BuildFile[]
}
