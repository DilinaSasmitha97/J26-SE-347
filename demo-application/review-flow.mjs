// Each list belongs to one active question. Never reuse it across new questions.
export function nextReview(review, prior = []) {
  if (!review?.question || !['Needs clarification','Clarify'].includes(review.status)) return review
  const key = review.question.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  if (!key || prior.includes(key) || prior.length >= 3) {
    return { ...review, status: 'Blocked', question: undefined,
      issue: 'I couldn’t resolve this question with the details provided. Please rephrase it.' }
  }
  return { ...review, asked: [...prior, key] }
}
