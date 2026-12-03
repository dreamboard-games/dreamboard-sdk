export const publicPackageNames = [
  "@dreamboard-games/sdk",
  "@dreamboard-games/table",
] as const;
export type PublicPackageName = (typeof publicPackageNames)[number];
export type PackageTarballs = Record<PublicPackageName, string>;
