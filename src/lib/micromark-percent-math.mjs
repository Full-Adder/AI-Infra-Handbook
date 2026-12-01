/**
 * micromark 扩展：行内数学用 `%%...%%` 定界。
 *
 * 为什么不直接开后置处理(end-of-parse)：
 *  - MDX 里 `{` 会被当成 JS 表达式、`_` 会被当成强调，
 *    只有像 `$$...$$` 那样在解析阶段整体当作“数学原文”吃掉才安全。
 *  - 明文里又有真美元金额（$0.018），所以不能用单 `$`。
 *
 * 这个扩展把 `%%…%%` 产出与 remark-math 完全相同的 token
 * （mathText / mathTextSequence / mathTextData / space / lineEnding），
 * 于是 remark-math 已注册的 mdast-util-math `inlineMath` 转换会直接接手，
 * 最终由 rehype-katex 渲染成行内 KaTeX。含义：正文字符串里写的 `%` 不必转义。
 */

import { markdownLineEnding } from 'micromark-util-character'

const PERCENT = 37
const OPEN = 2

/**
 * 构造 micromark 扩展，挂到文本的 `%` 字符上。
 *
 * @returns {import('micromark-util-types').Extension}
 */
export function percentInlineMath() {
  return {
    text: {[PERCENT]: percentMathText()}
  }
}

/**
 * @returns {import('micromark-util-types').Construct}
 */
function percentMathText() {
  return {
    tokenize: tokenizePercentMath,
    resolve: resolveMathText,
    previous,
    name: 'percentMathText'
  }

  /**
   * @this {import('micromark-util-types').TokenizeContext}
   * @type {import('micromark-util-types').Tokenizer}
   */
  function tokenizePercentMath(effects, ok, nok) {
    let sizeOpen = 0
    /** @type {number} */
    let size
    /** @type {import('micromark-util-types').Token} */
    let token
    return start

    /** @type {import('micromark-util-types').State} */
    function start(code) {
      effects.enter('mathText')
      effects.enter('mathTextSequence')
      return sequenceOpen(code)
    }

    /** @type {import('micromark-util-types').State} */
    function sequenceOpen(code) {
      // 只接受连续的 `%`，最多 OPEN(2) 个。
      if (code === PERCENT && sizeOpen < OPEN) {
        effects.consume(code)
        sizeOpen++
        return sequenceOpen
      }
      // 不足，说明是单个 `%`（比如「50%」），回退成普通文本。
      if (sizeOpen < OPEN) return nok(code)
      effects.exit('mathTextSequence')
      return between(code)
    }

    /** @type {import('micromark-util-types').State} */
    function between(code) {
      if (code === null) return nok(code)
      if (code === PERCENT) {
        token = effects.enter('mathTextSequence')
        size = 0
        return sequenceClose(code)
      }
      if (code === 32) {
        effects.enter('space')
        effects.consume(code)
        effects.exit('space')
        return between
      }
      if (markdownLineEnding(code)) {
        effects.enter('lineEnding')
        effects.consume(code)
        effects.exit('lineEnding')
        return between
      }
      effects.enter('mathTextData')
      return data(code)
    }

    /** @type {import('micromark-util-types').State} */
    function data(code) {
      if (code === null || code === 32 || code === PERCENT || markdownLineEnding(code)) {
        effects.exit('mathTextData')
        return between(code)
      }
      effects.consume(code)
      return data
    }

    /** @type {import('micromark-util-types').State} */
    function sequenceClose(code) {
      if (code === PERCENT) {
        effects.consume(code)
        size++
        return sequenceClose
      }
      if (size === sizeOpen) {
        effects.exit('mathTextSequence')
        effects.exit('mathText')
        return ok(code)
      }
      // 少于定界符个数，当作内容。
      token.type = 'mathTextData'
      return data(code)
    }
  }
}

/** @type {import('micromark-util-types').Resolver} */
function resolveMathText(events) {
  let tailExitIndex = events.length - 4
  let headEnterIndex = 3
  /** @type {number} */
  let index
  /** @type {number | undefined} */
  let enter

  if (
    (events[headEnterIndex][1].type === 'lineEnding' || events[headEnterIndex][1].type === 'space') &&
    (events[tailExitIndex][1].type === 'lineEnding' || events[tailExitIndex][1].type === 'space')
  ) {
    index = headEnterIndex
    while (++index < tailExitIndex) {
      if (events[index][1].type === 'mathTextData') {
        events[tailExitIndex][1].type = 'mathTextPadding'
        events[headEnterIndex][1].type = 'mathTextPadding'
        headEnterIndex += 2
        tailExitIndex -= 2
        break
      }
    }
  }

  index = headEnterIndex - 1
  tailExitIndex++
  while (++index <= tailExitIndex) {
    if (enter === undefined) {
      if (index !== tailExitIndex && events[index][1].type !== 'lineEnding') {
        enter = index
      }
    } else if (index === tailExitIndex || events[index][1].type === 'lineEnding') {
      events[enter][1].type = 'mathTextData'
      if (index !== enter + 2) {
        events[enter][1].end = events[index - 1][1].end
        events.splice(enter + 2, index - enter - 2)
        tailExitIndex -= index - enter - 2
        index = enter + 2
      }
      enter = undefined
    }
  }
  return events
}

/** @type {import('micromark-util-types').Previous} */
function previous(code) {
  return code !== PERCENT || this.events[this.events.length - 1][1].type === 'characterEscape'
}
