import { useState } from "react";
import { CircleAlert, KeyRound, LockKeyhole, LogIn } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { CardContent, CardDescription, CardHeader } from "./ui/card";

interface LoginProps {
  onLogin: (password: string) => void;
}

export function Login({ onLogin }: LoginProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Podaj hasło");
      return;
    }
    onLogin(password);
  };

  return (
    <div className="login-screen flex flex-col text-foreground">
      <main className="sheet m-auto w-full max-w-sm p-6">
        <CardHeader className="text-center">
          <h1 className="screen-title flex flex-col items-center gap-3">
            <span className="rounded-2xl bg-action/10 p-4 text-tint">
              <LockKeyhole className="size-8" aria-hidden="true" />
            </span>
            Budżet Domowy
          </h1>
          <CardDescription className="text-base mt-2">
            Zaloguj się, aby kontynuować
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="password" className="text-base font-semibold">
                <span className="flex items-center gap-2">
                  <KeyRound className="size-5" aria-hidden="true" />
                  Hasło
                </span>
              </Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                }}
                placeholder="Wpisz hasło dostępu"
                className="h-12 text-base"
                autoFocus
              />
              {error && (
                <p className="text-sm text-destructive mt-1 flex items-center gap-2">
                  <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}
            </div>
            <Button type="submit" className="w-full h-12 text-base">
              <LogIn className="size-5" aria-hidden="true" />
              Zaloguj się
            </Button>
          </form>
        </CardContent>
      </main>
    </div>
  );
}
