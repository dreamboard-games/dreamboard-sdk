import type { RuntimeTableRecord } from "../model/table";
import type {
  ZoneIdOfTable,
  ResourceIdOfTable,
  CardIdOfTable,
} from "../model/extract";

/** Shared inference surface for helpers that accept any authored phase. */
export interface AnyPhaseBuilder {
  readonly types: { readonly State: { readonly table: RuntimeTableRecord } };
}
export type ZoneIdOf<P extends AnyPhaseBuilder> = ZoneIdOfTable<
  P["types"]["State"]["table"]
>;
export type ResourceIdOf<P extends AnyPhaseBuilder> = ResourceIdOfTable<
  P["types"]["State"]["table"]
>;
export type CardIdOf<P extends AnyPhaseBuilder> = CardIdOfTable<
  P["types"]["State"]["table"]
>;
