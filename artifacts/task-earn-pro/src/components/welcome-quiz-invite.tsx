import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";

export function WelcomeQuizInvite() {
  const { user } = useAuth();
  const [location, setLocation] = useLocation();
  const [open, setOpen] = useState(false);
  const requestedForUser = useRef<number | null>(null);
  const eligible = Boolean(user && !user.isAdmin && !user.welcomeQuizCompleted && !user.welcomeQuizClaimed);

  useEffect(() => {
    if (!user) {
      requestedForUser.current = null;
      setOpen(false);
      return;
    }
    if (user.isAdmin || user.welcomeQuizCompleted || user.welcomeQuizClaimed) {
      setOpen(false);
      return;
    }
    if (requestedForUser.current === user.id) return;
    requestedForUser.current = user.id;
    setOpen(true);
  }, [user]);

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-center text-xl leading-snug">
              🎉 Congratulations, {user?.name}! We’re happy to have you with us.
            </DialogTitle>
            <DialogDescription className="pt-2 text-center text-base leading-6">
              Answer 10 quick questions to unlock your $1 welcome bonus.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center">
            <Button
              data-testid="button-start-welcome-quiz"
              className="w-full sm:w-auto"
              onClick={() => {
                setOpen(false);
                setLocation("/quiz");
              }}
            >
              Start the quiz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {eligible && location !== "/quiz" && (
        <Button
          data-testid="button-welcome-gift"
          aria-label="Open your $1 welcome quiz bonus"
          className="fixed z-[59] flex h-12 items-center gap-2 rounded-full bg-amber-500 px-4 text-white shadow-lg shadow-amber-500/25 hover:bg-amber-600"
          style={{
            right: "max(1rem, env(safe-area-inset-right))",
            bottom: "calc(144px + env(safe-area-inset-bottom))",
          }}
          onClick={() => {
            setOpen(false);
            setLocation("/quiz");
          }}
        >
          <Gift className="h-4 w-4" aria-hidden="true" />
          <span className="text-sm font-semibold">Claim $1 gift</span>
        </Button>
      )}
    </>
  );
}
