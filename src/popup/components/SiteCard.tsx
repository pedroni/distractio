import { faGear, faLockOpen } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type FormEvent,
    type ReactNode,
} from "react";

import { Button } from "@ui/Button";
import { ConfirmDeleteButton } from "@ui/ConfirmDeleteButton";
import { TextInput } from "@ui/TextInput";
import {
    getEnabledPresetLabels,
    usesSectionHidingOnly,
} from "../../shared/presets";
import {
    formatCountdownDuration,
    getTemporaryBlockRemainingMs,
    getTemporaryUnblockRemainingMs,
    isSiteRuleBlockingNow,
} from "../../shared/schedule";
import { resolveSchedulesForRule } from "../../shared/storage";
import type { NamedSchedule, SiteRule } from "../../shared/types";
import { getSiteIcon, getSiteIconHoverClassName } from "../siteMetadata";

type SiteCardProps = {
    now: Date;
    rule: SiteRule;
    schedules: NamedSchedule[];
    onEdit: () => void;
    onRemove: () => void;
    onTemporaryUnblock: () => Promise<void>;
};

type ArithmeticChallenge = {
    answer: number;
    prompt: string;
};

const QUICK_UNBLOCK_REVEAL_DELAY_MS = 500;

function Badge({
    children,
    active = false,
}: {
    children: ReactNode;
    active?: boolean;
}) {
    return (
        <span
            className={`border px-2 py-1 text-xs font-semibold ${
                active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-foreground"
            }`}
        >
            {children}
        </span>
    );
}

function getRandomInteger(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function createArithmeticChallenge(operation?: 0 | 1 | 2): ArithmeticChallenge {
    if (operation === undefined) {
        operation = getRandomInteger(0, 2) as 0 | 1 | 2;
    }

    if (operation === 0) {
        const left = getRandomInteger(18, 45);
        const right = getRandomInteger(15, 38);

        return {
            prompt: `${left} + ${right}`,
            answer: left + right,
        };
    }

    if (operation === 1) {
        const left = getRandomInteger(2, 19);
        const right = getRandomInteger(3, 20);

        if (left == 10 || right == 10) {
            // avoids having multiplication by 10.. too easy!
            return createArithmeticChallenge(1);
        }

        return {
            prompt: `${left} * ${right}`,
            answer: left * right,
        };
    }

    const first = getRandomInteger(50, 99);
    const second = getRandomInteger(15, 45);
    const left = Math.max(first, second);
    const right = Math.min(first, second);

    return {
        prompt: `${left} - ${right}`,
        answer: left - right,
    };
}

function getRuleLabel(
    rule: SiteRule,
    schedules: NamedSchedule[],
    now: Date,
): string {
    if (usesSectionHidingOnly(rule.domain) && rule.blockingMode === "always") {
        return "Sections hidden";
    }

    if (rule.blockingMode === "temporary") {
        const remainingMs = getTemporaryBlockRemainingMs(rule, now);

        return remainingMs && remainingMs > 0
            ? `Temporary - ${formatCountdownDuration(remainingMs)} left`
            : "Temporary";
    }

    if (rule.blockingMode === "always") {
        return "Always blocked";
    }

    const temporaryUnblockRemainingMs = getTemporaryUnblockRemainingMs(
        rule,
        now,
    );

    if (temporaryUnblockRemainingMs && temporaryUnblockRemainingMs > 0) {
        return `Scheduled - Unblocked ${formatCountdownDuration(temporaryUnblockRemainingMs)} left`;
    }

    const resolvedSchedules = resolveSchedulesForRule(rule, schedules);

    if (resolvedSchedules.length === 0) {
        return "Scheduled - No schedules";
    }

    return resolvedSchedules.length === 1
        ? `Scheduled - ${resolvedSchedules[0].name}`
        : `Scheduled - ${resolvedSchedules.length} schedules`;
}

export function SiteCard({
    now,
    rule,
    schedules,
    onEdit,
    onRemove,
    onTemporaryUnblock,
}: SiteCardProps) {
    const [isQuickUnblockVisible, setIsQuickUnblockVisible] = useState(false);
    const [challenge, setChallenge] = useState<ArithmeticChallenge | null>(
        null,
    );
    const [answerInput, setAnswerInput] = useState("");
    const [challengeError, setChallengeError] = useState<string | null>(null);
    const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
    const revealTimeoutRef = useRef<number | null>(null);
    const challengeSectionRef = useRef<HTMLElement | null>(null);
    const enabledPresetLabels = getEnabledPresetLabels(rule);
    const selectorCount = rule.customSelectors.length;
    const temporaryUnblockRemainingMs = getTemporaryUnblockRemainingMs(
        rule,
        now,
    );
    const resolvedRule = {
        ...rule,
        schedules: resolveSchedulesForRule(rule, schedules),
    };
    const blockingNow = isSiteRuleBlockingNow(resolvedRule, now);
    const quickUnblockEligible =
        rule.blockingMode === "scheduled" && blockingNow;
    const quickUnblockButtonVisible =
        quickUnblockEligible && (isQuickUnblockVisible || challenge !== null);
    const statusBadgeLabel =
        temporaryUnblockRemainingMs && temporaryUnblockRemainingMs > 0
            ? `Unblocked for ${formatCountdownDuration(temporaryUnblockRemainingMs)}`
            : blockingNow
              ? "Blocking now"
              : "Not blocking now";
    const statusBadgeActive =
        temporaryUnblockRemainingMs && temporaryUnblockRemainingMs > 0
            ? false
            : blockingNow;

    const clearRevealTimeout = useCallback((): void => {
        if (revealTimeoutRef.current === null) {
            return;
        }

        window.clearTimeout(revealTimeoutRef.current);
        revealTimeoutRef.current = null;
    }, []);

    function handleActionAreaEnter(): void {
        if (
            !quickUnblockEligible ||
            challenge !== null ||
            isQuickUnblockVisible
        ) {
            return;
        }

        clearRevealTimeout();
        revealTimeoutRef.current = window.setTimeout(() => {
            setIsQuickUnblockVisible(true);
            revealTimeoutRef.current = null;
        }, QUICK_UNBLOCK_REVEAL_DELAY_MS);
    }

    function handleActionAreaLeave(): void {
        clearRevealTimeout();

        if (challenge === null) {
            setIsQuickUnblockVisible(false);
        }
    }

    function handleOpenChallenge(): void {
        clearRevealTimeout();
        setChallenge(createArithmeticChallenge());
        setAnswerInput("");
        setChallengeError(null);
        setIsQuickUnblockVisible(true);

        setTimeout(() => {
            challengeSectionRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "nearest",
            });
        }, 0);
    }

    function handleCancelChallenge(): void {
        setChallenge(null);
        setAnswerInput("");
        setChallengeError(null);
        setIsSubmittingAnswer(false);
        setIsQuickUnblockVisible(false);
    }

    async function handleSubmitChallenge(
        event: FormEvent<HTMLFormElement>,
    ): Promise<void> {
        event.preventDefault();

        if (challenge === null || isSubmittingAnswer) {
            return;
        }

        if (!/^-?\d+$/.test(answerInput.trim())) {
            setChallengeError("Enter a whole-number answer.");
            return;
        }

        if (Number.parseInt(answerInput.trim(), 10) !== challenge.answer) {
            setChallengeError("Incorrect answer. Try again.");
            setAnswerInput("");
            return;
        }

        setIsSubmittingAnswer(true);
        setChallengeError(null);

        try {
            await onTemporaryUnblock();
            setChallenge(null);
            setAnswerInput("");
            setIsQuickUnblockVisible(false);
        } catch {
            setChallengeError("Could not unblock temporarily. Try again.");
        } finally {
            setIsSubmittingAnswer(false);
        }
    }

    useEffect(
        () => () => {
            clearRevealTimeout();
        },
        [clearRevealTimeout],
    );

    useEffect(() => {
        if (quickUnblockEligible) {
            return;
        }

        clearRevealTimeout();
        setIsQuickUnblockVisible(false);
        setChallenge(null);
        setAnswerInput("");
        setChallengeError(null);
        setIsSubmittingAnswer(false);
    }, [clearRevealTimeout, quickUnblockEligible]);

    return (
        <article className="group border border-border p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-3">
                        <span className="inline-flex h-9 w-9! shrink-0 items-center justify-center border border-border">
                            <FontAwesomeIcon
                                icon={getSiteIcon(rule.domain)}
                                className={`text-muted-foreground transition-colors ${getSiteIconHoverClassName(rule.domain)}`}
                            />
                        </span>
                        <div className="min-w-0">
                            <h2 className="truncate text-lg font-bold">
                                {rule.domain}
                            </h2>
                            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                {getRuleLabel(rule, schedules, now)}
                            </p>
                        </div>
                    </div>
                </div>

                <div
                    className="flex items-center gap-2"
                    onMouseEnter={handleActionAreaEnter}
                    onMouseLeave={handleActionAreaLeave}
                >
                    {rule.blockingMode === "scheduled" ? (
                        <div
                            className={`w-9 shrink-0 transition-opacity duration-150 ${
                                quickUnblockButtonVisible
                                    ? "opacity-100"
                                    : "pointer-events-none opacity-0"
                            }`}
                            aria-hidden={!quickUnblockButtonVisible}
                        >
                            <Button
                                size="icon"
                                aria-label={`Temporarily unblock ${rule.domain}`}
                                disabled={
                                    !quickUnblockButtonVisible ||
                                    isSubmittingAnswer
                                }
                                tabIndex={quickUnblockButtonVisible ? 0 : -1}
                                onClick={handleOpenChallenge}
                            >
                                <FontAwesomeIcon icon={faLockOpen} />
                            </Button>
                        </div>
                    ) : null}

                    <Button
                        size="icon"
                        aria-label={`Edit ${rule.domain}`}
                        onClick={onEdit}
                    >
                        <FontAwesomeIcon icon={faGear} />
                    </Button>
                    <ConfirmDeleteButton
                        ariaLabel={`Remove ${rule.domain}`}
                        confirmAriaLabel={`Confirm remove ${rule.domain}`}
                        onConfirm={onRemove}
                    />
                </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
                <Badge active={statusBadgeActive}>{statusBadgeLabel}</Badge>

                {enabledPresetLabels.map((label) => (
                    <Badge key={label}>{label}</Badge>
                ))}

                {selectorCount > 0 ? (
                    <Badge>
                        {selectorCount} selector{selectorCount === 1 ? "" : "s"}
                    </Badge>
                ) : null}
            </div>

            {challenge ? (
                <section
                    ref={challengeSectionRef}
                    className="mt-4 space-y-3 border-t border-border pt-4"
                >
                    <div>
                        <p className="text-sm font-bold">Temporary unblock</p>
                        <p className="text-sm text-muted-foreground">
                            Solve {challenge.prompt} to unblock this site for 5
                            minutes.
                        </p>
                    </div>

                    <form
                        className="space-y-3"
                        onSubmit={(event) => void handleSubmitChallenge(event)}
                    >
                        <TextInput
                            value={answerInput}
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="Answer"
                            onChange={(event) => {
                                setAnswerInput(event.target.value);

                                if (challengeError) {
                                    setChallengeError(null);
                                }
                            }}
                        />

                        {challengeError ? (
                            <p className="text-sm font-semibold text-foreground">
                                {challengeError}
                            </p>
                        ) : null}

                        <div className="flex gap-2">
                            <Button
                                variant="primary"
                                type="submit"
                                disabled={isSubmittingAnswer}
                            >
                                {isSubmittingAnswer ? "Checking..." : "Unblock"}
                            </Button>
                            <Button
                                variant="secondary"
                                onClick={handleCancelChallenge}
                                disabled={isSubmittingAnswer}
                            >
                                Cancel
                            </Button>
                        </div>
                    </form>
                </section>
            ) : null}
        </article>
    );
}
