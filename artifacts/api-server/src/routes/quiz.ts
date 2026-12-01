import { Router } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db, notificationsTable, transactionsTable, usersTable } from "@workspace/db";
import { SubmitQuizBody } from "@workspace/api-zod";
import { requireAuth, type AuthRequest } from "../middlewares/requireAuth";

const router = Router();

const WELCOME_QUIZ_QUESTIONS = [
  { id: 1, question: "How many days are there in a week?", options: ["5", "7", "10"] },
  { id: 2, question: "Which animal says “meow”?", options: ["Cat", "Dog", "Cow"] },
  { id: 3, question: "What do you use to tell the time?", options: ["A clock", "A spoon", "A book"] },
  { id: 4, question: "What is 2 + 3?", options: ["4", "5", "6"] },
  { id: 5, question: "Which one is a fruit?", options: ["Mango", "Chair", "Shoe"] },
  { id: 6, question: "Which planet do we live on?", options: ["Mars", "Earth", "Venus"] },
  { id: 7, question: "What do bees make?", options: ["Milk", "Bread", "Honey"] },
  { id: 8, question: "In which direction does the sun rise?", options: ["East", "West", "North"] },
  { id: 9, question: "What do plants need to grow?", options: ["Water", "Plastic", "Glass"] },
  { id: 10, question: "Which is the biggest?", options: ["An elephant", "A mouse", "A bee"] },
] as const;

router.post("/quiz/offer-seen", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    const [shown] = await db.update(usersTable)
      .set({ welcomeQuizOfferSeen: true })
      .where(and(
        eq(usersTable.id, req.userId!),
        eq(usersTable.welcomeQuizOfferSeen, false),
        eq(usersTable.welcomeQuizCompleted, false),
        eq(usersTable.welcomeQuizClaimed, false),
      ))
      .returning({ id: usersTable.id });

    res.json({ showOffer: Boolean(shown) });
  } catch (err) {
    req.log.error(err, "Could not mark welcome quiz offer as seen");
    res.status(500).json({ error: "The welcome quiz invitation could not be loaded." });
  }
});

router.get("/quiz/questions", requireAuth, async (_req, res): Promise<void> => {
  res.json(WELCOME_QUIZ_QUESTIONS);
});

router.post("/quiz/submit", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = SubmitQuizBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please answer all 10 questions before continuing." });
    return;
  }

  const answers = parsed.data.answers;
  const answersByQuestion = new Map(answers.map((answer) => [answer.questionId, answer.answer]));
  const allAnswered = answers.length === WELCOME_QUIZ_QUESTIONS.length &&
    WELCOME_QUIZ_QUESTIONS.every((question) => {
      const answer = answersByQuestion.get(question.id);
      const options: readonly string[] = question.options;
      return typeof answer === "string" && options.includes(answer);
    });

  if (!allAnswered) {
    res.status(400).json({ error: "Please answer all 10 questions before continuing." });
    return;
  }

  try {
    await db.update(usersTable)
      .set({ welcomeQuizCompleted: true })
      .where(and(
        eq(usersTable.id, req.userId!),
        eq(usersTable.welcomeQuizCompleted, false),
        eq(usersTable.welcomeQuizClaimed, false),
      ));

    res.json({
      completed: true,
      message: "Your $1 welcome bonus is ready to claim.",
    });
  } catch (err) {
    req.log.error(err, "Could not save welcome quiz completion");
    res.status(500).json({ error: "Your quiz could not be saved. Please try again." });
  }
});

router.post("/quiz/claim", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    const result = await db.transaction(async (tx) => {
      const [updatedUser] = await tx.update(usersTable).set({
        welcomeQuizClaimed: true,
        balance: sql`${usersTable.balance} + 1`,
        totalEarned: sql`${usersTable.totalEarned} + 1`,
        totalBonusEarnings: sql`${usersTable.totalBonusEarnings} + 1`,
      }).where(and(
        eq(usersTable.id, req.userId!),
        eq(usersTable.welcomeQuizCompleted, true),
        eq(usersTable.welcomeQuizClaimed, false),
      )).returning({
        id: usersTable.id,
        balance: usersTable.balance,
      });

      if (!updatedUser) {
        const [user] = await tx.select({
          balance: usersTable.balance,
          completed: usersTable.welcomeQuizCompleted,
          claimed: usersTable.welcomeQuizClaimed,
        }).from(usersTable).where(eq(usersTable.id, req.userId!));
        if (user?.claimed) {
          return { kind: "already-claimed" as const, balance: user.balance };
        }
        return { kind: "not-eligible" as const, user };
      }

      await tx.insert(transactionsTable).values({
        userId: updatedUser.id,
        type: "bonus",
        amount: 1,
        status: "completed",
        description: "Welcome Quiz Bonus",
      });
      await tx.insert(notificationsTable).values({
        userId: updatedUser.id,
        type: "bonus",
        title: "Welcome bonus claimed",
        message: "$1.00 welcome quiz bonus added to your wallet.",
      });

      return { kind: "claimed" as const, balance: updatedUser.balance };
    });

    if (result.kind === "not-eligible") {
      res.status(400).json({ error: "Complete all 10 questions before claiming your welcome bonus." });
      return;
    }

    if (result.kind === "already-claimed") {
      res.json({
        message: "Your $1.00 welcome bonus is already in your wallet.",
        amount: 1,
        balance: result.balance,
        alreadyClaimed: true,
      });
      return;
    }

    res.json({
      message: "$1.00 welcome bonus added to your wallet.",
      amount: 1,
      balance: result.balance,
      alreadyClaimed: false,
    });
  } catch (err) {
    req.log.error(err, "Could not credit welcome quiz bonus");
    res.status(500).json({ error: "Your welcome bonus could not be claimed. Please try again." });
  }
});

export default router;
