export type ProtoPickPayload = {
  editId: string
  tag: string
  text: string
  html: string
  imgSrc: string
  isText: boolean
  hasImg: boolean
}

export type ProtoAiEditPayload = ProtoPickPayload & {
  pageName: string
  userNote: string
}
