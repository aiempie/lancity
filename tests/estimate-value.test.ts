import assert from 'node:assert/strict'
import { test } from 'vitest'
import { ServiceError } from '../src/server/common/errors'
import { assertNumericEstimateValues, isTimeEstimate } from '../src/server/estimate/numeric'
import {
  estimateValueError,
  estimateValuesError,
  formatEstimateMinutes,
  formatEstimateValue
} from '../src/lib/estimate/value'

test('time estimates read like upstream: minutes as hours and minutes', () => {
  assert.equal(formatEstimateMinutes(150), '2h 30m')
  assert.equal(formatEstimateMinutes('60'), '1h')
  assert.equal(formatEstimateMinutes('45'), '45m')
  assert.equal(formatEstimateMinutes('390'), '6h 30m')
  assert.equal(formatEstimateMinutes('abc'), 'abc')
  assert.equal(formatEstimateValue('time', '330'), '5h 30m')
  assert.equal(formatEstimateValue('points', '330'), '330')
  assert.equal(formatEstimateValue('categories', 'XL'), 'XL')
})

test('estimate values follow the rules of upstream form, without its cap of 6 values', () => {
  assert.equal(estimateValueError('points', '2.5', ['1']), null)
  assert.equal(estimateValueError('points', '0', []), 'numeric')
  assert.equal(estimateValueError('points', 'M', []), 'numeric')
  assert.equal(estimateValueError('points', '2', ['2.0']), 'duplicate')
  assert.equal(estimateValueError('time', '90', ['60']), null)
  assert.equal(estimateValueError('time', '0', []), 'time')
  assert.equal(estimateValueError('time', '1.5', []), 'time')
  assert.equal(estimateValueError('categories', 'M', ['S']), null)
  assert.equal(estimateValueError('categories', '3', []), 'character')
  assert.equal(estimateValueError('categories', ' M ', ['M']), 'duplicate')
  assert.equal(estimateValueError('categories', '', []), 'empty')
  assert.equal(estimateValueError('categories', 'x'.repeat(21), []), 'length')
  const many = Array.from({ length: 12 }, (_, index) => String((index + 1) * 30))
  assert.equal(estimateValuesError('time', many), null)
})

test('the server accepts time values only as whole minutes above 0', () => {
  assert.equal(isTimeEstimate('120'), true)
  assert.equal(isTimeEstimate(' 15 '), true)
  assert.equal(isTimeEstimate('0'), false)
  assert.equal(isTimeEstimate('1.5'), false)
  assert.equal(isTimeEstimate('2h'), false)
  assert.doesNotThrow(() => assertNumericEstimateValues('time', ['60', '90', undefined]))
  assert.throws(
    () => assertNumericEstimateValues('time', ['60', '1.5']),
    (error: unknown) => error instanceof ServiceError && error.status === 400
  )
  assert.doesNotThrow(() => assertNumericEstimateValues('categories', ['1']))
})
