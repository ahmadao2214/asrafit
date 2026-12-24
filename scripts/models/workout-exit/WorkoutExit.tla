---------------------------- MODULE WorkoutExit ----------------------------
(* Leaving Execute with sets still to save: hooks/useExecuteScreen.ts,       *)
(* lib/executeStage.ts, hooks/usePauseResume.ts and hooks/useSetLog.ts.      *)
(* A log is a number of sets. The server keeps every set it was ever sent    *)
(* (lib/sessionSetWrites.ts), so it holds the largest log that reached it.   *)
EXTENDS Naturals

CONSTANTS
  Sets,                 \* sets the athlete can log
  StepBackWhileLeaving, \* TRUE: "Keep going" works while the pause is on its way
  DropSaveOnLeave       \* TRUE: a save still waiting is cancelled with the screen

VARIABLES
  stage,   \* "lift", "askPause", "leaving" or "gone"
  ended,   \* endedRef: a pause is on its way, so no save is armed
  logged,  \* sets logged on the screen
  saved,   \* sets the server has
  waiting, \* the autosave timer is armed
  saves,   \* logs sent by saves the server has not answered
  pause,   \* logs sent by pauses the server has not answered
  awaited  \* the screen is waiting for a pause (it gives up after 8 seconds)

vars == <<stage, ended, logged, saved, waiting, saves, pause, awaited>>

Logs == 0..Sets
Max(a, b) == IF a > b THEN a ELSE b

TypeOK ==
  /\ stage \in {"lift", "askPause", "leaving", "gone"}
  /\ logged \in Logs /\ saved \in Logs
  /\ saves \subseteq Logs /\ pause \subseteq Logs
  /\ {ended, waiting, awaited} \subseteq BOOLEAN

Init ==
  /\ stage = "lift" /\ ended = FALSE /\ logged = 0 /\ saved = 0
  /\ waiting = FALSE /\ saves = {} /\ pause = {} /\ awaited = FALSE

LogSet ==
  /\ stage = "lift" /\ logged < Sets
  /\ logged' = logged + 1
  /\ waiting' = (waiting \/ ~ended)
  /\ UNCHANGED <<stage, ended, saved, saves, pause, awaited>>

SaveSent ==
  /\ waiting
  /\ waiting' = FALSE /\ saves' = saves \union {logged}
  /\ UNCHANGED <<stage, ended, logged, saved, pause, awaited>>

SaveLands ==
  \E log \in saves :
    /\ saves' = saves \ {log} /\ saved' = Max(saved, log)
    /\ UNCHANGED <<stage, ended, logged, waiting, pause, awaited>>

(* A refused save is tried again while the screen is up. Convex holds an     *)
(* offline one until it gets through, so one sent on the way out lands.      *)
SaveFails ==
  \E log \in saves :
    /\ stage # "gone"
    /\ saves' = saves \ {log} /\ waiting' = (waiting \/ ~ended)
    /\ UNCHANGED <<stage, ended, logged, saved, pause, awaited>>

AskPause ==
  /\ stage = "lift" /\ stage' = "askPause"
  /\ UNCHANGED <<ended, logged, saved, waiting, saves, pause, awaited>>

KeepGoing ==
  /\ stage = "askPause" \/ (StepBackWhileLeaving /\ stage = "leaving")
  /\ stage' = "lift"
  /\ UNCHANGED <<ended, logged, saved, waiting, saves, pause, awaited>>

(* From the dialog, or from "Finish later" with no dialog. *)
Leave ==
  /\ stage \in {"lift", "askPause"} /\ ~ended
  /\ stage' = "leaving" /\ ended' = TRUE /\ waiting' = FALSE
  /\ pause' = pause \union {logged} /\ awaited' = TRUE
  /\ UNCHANGED <<logged, saved, saves>>

(* Any pause may land while one is awaited: an older one, given up on, does  *)
(* not end the wait. Only the newest, with the log as it was then, does.     *)
PauseLands ==
  \E log \in pause :
    /\ pause' = pause \ {log} /\ saved' = Max(saved, log)
    /\ IF awaited /\ \A other \in pause : other <= log
         THEN /\ stage' = "gone" /\ awaited' = FALSE /\ UNCHANGED waiting
         ELSE /\ waiting' = (waiting \/ (~ended /\ stage # "gone"))
              /\ UNCHANGED <<stage, awaited>>
    /\ UNCHANGED <<ended, logged, saves>>

(* It failed, or took too long and may still land. The athlete stays, and    *)
(* the log is saved again: also from a screen that has gone meanwhile.       *)
PauseGivenUp ==
  /\ awaited
  /\ awaited' = FALSE /\ ended' = FALSE /\ waiting' = TRUE
  /\ stage' = IF stage = "gone" THEN "gone" ELSE "lift"
  /\ \/ pause' = pause
     \/ \E log \in pause : pause' = pause \ {log}
  /\ UNCHANGED <<logged, saved, saves>>

(* The browser's Back: the screen goes away with no pause of its own. *)
ScreenGone ==
  /\ stage # "gone" /\ stage' = "gone"
  /\ waiting' = FALSE
  /\ saves' = IF waiting /\ ~DropSaveOnLeave THEN saves \union {logged} ELSE saves
  /\ UNCHANGED <<ended, logged, saved, pause, awaited>>

Settled == stage = "gone" /\ ~waiting /\ saves = {} /\ pause = {}
Done == Settled /\ UNCHANGED vars

Next ==
  \/ LogSet \/ SaveSent \/ SaveLands \/ SaveFails \/ AskPause \/ KeepGoing
  \/ Leave \/ PauseLands \/ PauseGivenUp \/ ScreenGone \/ Done

Spec == Init /\ [][Next]_vars /\ WF_vars(PauseGivenUp)

---------------------------------------------------------------------------
(* Once the athlete has left and nothing is on its way, the server has       *)
(* every set they logged.                                                    *)
NoSetLost == Settled => saved = logged

(* No set is logged into a screen that has stopped saving. *)
StageAgrees == stage \in {"lift", "askPause"} => ~ended

(* Leaving always ends: on Today, or back on the lift. *)
LeavingEnds == stage = "leaving" ~> stage # "leaving"
=============================================================================
