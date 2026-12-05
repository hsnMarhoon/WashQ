export default function applyIdTransform(schema, privateFields = []) {
  schema.set('toJSON', {
    transform(_doc, result) {
      result.id = String(result._id)
      delete result._id
      for (const field of privateFields) delete result[field]
      return result
    },
  })
}
