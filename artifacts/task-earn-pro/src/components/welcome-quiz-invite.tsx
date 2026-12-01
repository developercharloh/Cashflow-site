import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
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
  const [, setLocation] = useLocation();
  const [open, setOpen] = useState(false);
  const requestedForUser = useRef<number | null>(null);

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
  );
}
