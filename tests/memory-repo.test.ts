import { MemoryRepo } from "../src/lib/db/memory";
import { repoContract } from "./repo-contract";

repoContract("in-memory", async () => new MemoryRepo());
