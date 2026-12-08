import { createContext, useContext, useMemo, type ReactNode } from "react";
import {
  freePlayActionLabels,
  type FreePlayAction,
} from "./free-play-messages";
import { tableMessages, type TableLocale } from "./table-messages";

type LocaleOptions = {
  locale: TableLocale;
  /** Full interaction keys mapped to the Free Play tools that created them. */
  freePlayActions?: Readonly<Partial<Record<string, FreePlayAction>>>;
  /** Localized labels for game-owned interactions, keyed by full interaction key. */
  interactionLabels?: Readonly<Partial<Record<string, string>>>;
};

function presentation({
  locale,
  freePlayActions,
  interactionLabels,
}: LocaleOptions) {
  const messages = tableMessages[locale];
  return {
    locale,
    messages,
    freePlayAction: (key: string) => freePlayActions?.[key],
    actionLabel: ({ key, label }: { key: string; label: string }) => {
      const tool = freePlayActions?.[key];
      return (
        interactionLabels?.[key] ??
        (tool && locale !== "en" ? freePlayActionLabels[locale][tool] : label)
      );
    },
  };
}

const TablePresentation = createContext(presentation({ locale: "en" }));

/** Sets the presentation language for table controls, including portalled menus and dialogs. */
export function TableLocaleProvider({
  locale,
  freePlayActions,
  interactionLabels,
  children,
}: LocaleOptions & { children: ReactNode }) {
  const value = useMemo(
    () => presentation({ locale, freePlayActions, interactionLabels }),
    [locale, freePlayActions, interactionLabels],
  );
  return <TablePresentation value={value}>{children}</TablePresentation>;
}

export function useTablePresentation() {
  return useContext(TablePresentation);
}

export function useTableMessages() {
  return useTablePresentation().messages;
}
