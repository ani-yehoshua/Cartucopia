export function isUnanimousMatch(memberCount: number, votes: boolean[]): boolean {
  return memberCount >= 2 && votes.length === memberCount && votes.every(Boolean);
}
