import { lazy, Suspense, type ReactNode } from "react";

interface UnauthenticatedLayoutProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
}

const PhysicsBackground = lazy(() =>
  import("@peas/features").then((mod) => ({ default: mod.PhysicsBackground }))
);

/** The sign-in, sign-up, and password-reset shell. */
export function UnauthenticatedLayout({
  children,
  title,
  subtitle,
}: UnauthenticatedLayoutProps) {
  return (
    <div className="h-full overflow-auto bg-navigation dark:bg-primary-950">
      <Suspense
        fallback={
          <main className="flex min-h-full items-center justify-center p-4">
            <ShellCard title={title} subtitle={subtitle}>
              {children}
            </ShellCard>
          </main>
        }
      >
        <PhysicsBackground>
          <main className="flex min-h-full items-center justify-center p-4">
            <ShellCard title={title} subtitle={subtitle}>
              {children}
            </ShellCard>
          </main>
        </PhysicsBackground>
      </Suspense>
    </div>
  );
}

function ShellCard({
  children,
  title,
  subtitle,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
}) {
  return (
    <div className="w-full max-w-md rounded-lg bg-background bg-card/90 p-10 shadow-lg backdrop-blur-sm dark:bg-greyscale-800/90">
      {(title || subtitle) && (
        <div className="mb-8 text-center">
          {title && (
            <h1 className="mb-2 text-2xl font-bold text-greyscale-900 dark:text-greyscale-100">
              {title}
            </h1>
          )}
          {subtitle && (
            <p className="text-greyscale-600 dark:text-greyscale-400">
              {subtitle}
            </p>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
