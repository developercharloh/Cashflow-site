import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetMeQueryKey,
  getGetTransactionsQueryKey,
  getGetWalletQueryKey,
  useClaimWelcomeQuizBonus,
  useGetQuizQuestions,
  useSubmitQuiz,
} from "@workspace/api-client-react";
import { ArrowLeft, Check, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

const COMPLETION_MESSAGE = "You did it, {name}! Your $1 welcome bonus is ready.";

function getApiErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== "object" || !("data" in error)) return fallback;
  const data = (error as { data?: unknown }).data;
  if (!data || typeof data !== "object" || !("error" in data)) return fallback;
  return String((data as { error: unknown }).error);
}

export default function QuizPage() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const questionsQuery = useGetQuizQuestions();
  const submitMutation = useSubmitQuiz();
  const claimMutation = useClaimWelcomeQuizBonus();
  const questions = questionsQuery.data;
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [completed, setCompleted] = useState(Boolean(user?.welcomeQuizCompleted));
  const [claimed, setClaimed] = useState(Boolean(user?.welcomeQuizClaimed));

  useEffect(() => {
    if (user?.welcomeQuizCompleted) setCompleted(true);
    if (user?.welcomeQuizClaimed) setClaimed(true);
  }, [user?.welcomeQuizClaimed, user?.welcomeQuizCompleted]);

  const currentQuestion = questions?.[questionIndex];
  const selectedAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;

  function completeQuiz() {
    if (!questions) return;
    submitMutation.mutate({
      data: {
        answers: questions.map((question) => ({
          questionId: question.id,
          answer: answers[question.id] ?? "",
        })),
      },
    }, {
      onSuccess: () => {
        setCompleted(true);
        void queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
      },
      onError: (error) => {
        const message = getApiErrorMessage(error, "Your answers could not be saved. Please try again.");
        toast({ title: "Quiz not submitted", description: message, variant: "destructive" });
      },
    });
  }

  function claimBonus() {
    claimMutation.mutate(undefined, {
      onSuccess: (result) => {
        setClaimed(true);
        void queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetWalletQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetTransactionsQueryKey() });
        toast({
          title: "Welcome bonus claimed",
          description: result.alreadyClaimed ? "Your $1.00 welcome bonus is already in your wallet." : "$1.00 has been added to your wallet.",
        });
        setLocation("/wallet");
      },
      onError: (error) => {
        const message = getApiErrorMessage(error, "Your welcome bonus could not be claimed. Please try again.");
        toast({ title: "Could not claim bonus", description: message, variant: "destructive" });
      },
    });
  }

  if (questionsQuery.isLoading) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center px-5 py-12">
        <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your questions…
        </div>
      </main>
    );
  }

  if (questionsQuery.isError || !questions?.length) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-5 py-12 text-center">
        <h1 className="font-serif text-2xl">Quiz unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">We couldn’t load the questions. Please try again.</p>
        <Button data-testid="button-retry-welcome-quiz" className="mt-5" onClick={() => void questionsQuery.refetch()}>
          Try again
        </Button>
      </main>
    );
  }

  if (claimed || user?.welcomeQuizClaimed) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-5 py-12 text-center">
        <div className="mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Check className="h-8 w-8" />
        </div>
        <h1 className="font-serif text-3xl">Welcome bonus claimed</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Your $1 welcome bonus has been claimed.</p>
        <Link href="/wallet" className="mt-7">
          <Button data-testid="link-welcome-bonus-wallet">View Wallet</Button>
        </Link>
      </main>
    );
  }

  if (completed || user?.welcomeQuizCompleted) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-5 py-12 text-center">
        <div className="mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Sparkles className="h-8 w-8" />
        </div>
        <h1 data-testid="text-welcome-quiz-complete" className="font-serif text-2xl leading-snug">
          🎉 {COMPLETION_MESSAGE.replace("{name}", user?.name ?? "there")}
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Tap below to claim it.</p>
        <Button
          data-testid="button-claim-welcome-bonus"
          className="mt-7 w-full sm:w-auto"
          onClick={claimBonus}
          disabled={claimMutation.isPending}
        >
          {claimMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Claim my $1 welcome bonus
        </Button>
      </main>
    );
  }

  if (!currentQuestion) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-5 py-12 text-center">
        <h1 className="font-serif text-2xl">Quiz unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">We couldn’t find this question. Please reload and try again.</p>
        <Button data-testid="button-reload-welcome-quiz" className="mt-5" onClick={() => void questionsQuery.refetch()}>
          Reload questions
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-5 py-8">
      <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to home
      </Link>

      <section className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[.18em] text-muted-foreground">Welcome quiz</p>
            <h1 className="mt-1 font-serif text-2xl">Question {questionIndex + 1} of {questions.length}</h1>
          </div>
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Sparkles className="h-5 w-5" />
          </div>
        </div>

        <div className="mt-5 h-2 overflow-hidden rounded-full bg-muted" aria-label={`Question ${questionIndex + 1} of ${questions.length}`}>
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${((questionIndex + 1) / questions.length) * 100}%` }}
          />
        </div>

        <h2 data-testid={`text-quiz-question-${currentQuestion.id}`} className="mt-7 text-lg font-semibold leading-7">
          {currentQuestion.question}
        </h2>
        <div className="mt-4 space-y-3" role="radiogroup" aria-label={currentQuestion.question}>
          {currentQuestion.options.map((option) => {
            const selected = selectedAnswer === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`answer-quiz-${currentQuestion.id}-${option.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                onClick={() => setAnswers((existing) => ({ ...existing, [currentQuestion.id]: option }))}
                className={`flex min-h-12 w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                  selected ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background hover:bg-muted/60"
                }`}
              >
                <span>{option}</span>
                {selected && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div className="mt-7 flex justify-between gap-3">
          <Button
            data-testid="button-quiz-previous"
            variant="outline"
            onClick={() => setQuestionIndex((index) => Math.max(0, index - 1))}
            disabled={questionIndex === 0 || submitMutation.isPending}
          >
            Previous
          </Button>
          {questionIndex < questions.length - 1 ? (
            <Button
              data-testid="button-quiz-next"
              onClick={() => setQuestionIndex((index) => Math.min(questions.length - 1, index + 1))}
              disabled={!selectedAnswer}
            >
              Next
            </Button>
          ) : (
            <Button
              data-testid="button-quiz-finish"
              onClick={completeQuiz}
              disabled={!selectedAnswer || submitMutation.isPending}
            >
              {submitMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Finish
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
