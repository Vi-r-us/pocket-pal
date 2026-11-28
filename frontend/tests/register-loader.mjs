import { register } from "node:module"

register(new URL("./resolve-alias.mjs", import.meta.url))
