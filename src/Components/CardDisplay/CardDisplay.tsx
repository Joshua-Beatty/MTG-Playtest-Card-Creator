import { useState, type ChangeEvent } from 'react'
import { Button, IconButton, Image, Input, ButtonGroup, Select, Spinner, useDisclosure, Modal, ModalBody, ModalCloseButton, ModalContent, ModalHeader, ModalOverlay } from '@chakra-ui/react'
import { Card } from 'scryfall-api';
import "./cardDisplay.css"
import { FaPlus, FaMinus } from "react-icons/fa";
import { FaRegTrashCan } from "react-icons/fa6";
import { Deck, DeckEntry, entryTemplateId } from '../../tools/types';
import ArtPicker from './ArtPicker';
import debounce from 'lodash/debounce';
import { SCAN_TEMPLATE_ID, getTemplate, templatesFor } from '../../render/templates';
import { useCardPreview } from '../../render/useCardPreview';

function DeckCard(props: { entry: DeckEntry, isDisabled: boolean, onChange: () => void, onRemove: () => void, onPickArt: () => void }) {
  const { entry, isDisabled, onChange } = props;
  const card = entry.card;
  const templateId = entryTemplateId(entry);
  const rendered = templateId !== SCAN_TEMPLATE_ID;
  const available = templatesFor(card);
  const preview = useCardPreview(card, templateId, entry.customArt);
  const isDoubleFaced = !!card?.card_faces?.[0]?.image_uris;
  // Double-faced cards show their back as a small overlay, rendered or scanned to match the front.
  const rendersBack = rendered && getTemplate(templateId)?.faces === 2;
  const backPreview = useCardPreview(card, templateId, undefined, 1, rendersBack);
  const backImage = rendersBack ? backPreview.url : card?.card_faces?.[1]?.image_uris?.large;
  const scan = card?.image_uris?.large || card?.card_faces?.[0]?.image_uris?.large;

  function uploadArt(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      entry.customArt = reader.result as string;
      onChange();
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="mainCardChild">
      <div style={{ display: "flex", alignItems: "center" }}>
        <div style={{ marginRight: "auto", flex: "1 1 0", minWidth: 0 }}>
          <p> Quantity: {entry.count} </p>

          {available.length > 0 ?
            <Select isDisabled={isDisabled} size='xs' width="100%" maxW="19ch" value={templateId} aria-label="Card template" onChange={(x) => {
              if (x.target.value === SCAN_TEMPLATE_ID)
                delete entry.template
              else
                entry.template = x.target.value;
              onChange();
            }}>
              <option value={SCAN_TEMPLATE_ID}>Original scan</option>
              {available.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
            : null}

          {isDoubleFaced ?
            <Select isDisabled={isDisabled} size='xs' width="fit-content" value={entry.faces || ""} onChange={(x) => {
              entry.faces = x.target.value as "front" | "back"
              if (!x.target.value)
                delete entry.faces
              onChange();
            }}>
              <option value=''>Both Faces</option>
              <option value='front'>Front Only</option>
              <option value='back'>Back Only</option>
            </Select>
            : null}
        </div>

        <ButtonGroup isDisabled={isDisabled} padding="7px" >
          <IconButton aria-label='Add a copy' icon={<FaPlus />} fontSize='20px' onClick={() => {
            entry.count++;
            onChange();
          }} />
          <IconButton aria-label='Remove a copy' icon={<FaMinus />} fontSize='20px' onClick={() => {
            if (entry.count <= 1) return;
            entry.count--;
            onChange();
          }} />
          <IconButton aria-label='Remove card' icon={<FaRegTrashCan />} fontSize='20px' onClick={props.onRemove} />
        </ButtonGroup>
      </div>

      <div style={{ position: "relative" }}>
        <Image
          style={{ cursor: isDisabled ? "" : "pointer", opacity: rendered && preview.loading ? 0.5 : 1, borderRadius: rendered && preview.url ? "4.75% / 3.5%" : undefined }}
          src={(rendered && preview.url) || scan}
          alt={card.name}
          onClick={() => { if (!isDisabled) props.onPickArt(); }} />
        {rendered && preview.loading ?
          <Spinner style={{ position: "absolute", top: "calc(50% - 12px)", left: "calc(50% - 12px)" }} />
          : null}
      </div>
      {isDoubleFaced && backImage ?
        <div style={{ height: 0 }}><Image style={{
          position: "relative",
          width: "50%",
          top: 0,
          left: 0,
          transform: "translate(100%,-100%)",
          pointerEvents: "none",
          borderRadius: rendersBack ? "4.75% / 3.5%" : undefined
        }} src={backImage}></Image></div>
        : null}

      {rendered ?
        <div style={{ display: "flex", gap: "6px", marginTop: "4px", flexWrap: "wrap", alignItems: "center" }}>
          <Button as="label" size="xs" cursor="pointer" isDisabled={isDisabled}>
            Upload art
            <input type="file" accept="image/*" style={{ display: "none" }} disabled={isDisabled} onChange={uploadArt} />
          </Button>
          {entry.customArt ?
            <Button size="xs" isDisabled={isDisabled} onClick={() => { delete entry.customArt; onChange(); }}>Use Scryfall art</Button>
            : null}
          {isDoubleFaced ? <span style={{ fontSize: "12px" }}>Uploaded art goes on the front face.</span> : null}
          {preview.failed ? <span style={{ fontSize: "12px" }}>Render failed; the scan will be printed.</span> : null}
        </div>
        : null}
    </div>
  )
}

function CardDisplay(props: { cards: Deck, updateCardsCallBack: (newCards: Deck) => void, isDisabled: boolean }) {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const [cardInfo, setCardInfo] = useState({ index: -1, name: "" })
  const [setCode, setSetCode] = useState("")

  const [cardSearchChanged] = useState(() => {
    return debounce((setCode: string) => {
      setSetCode(setCode)
    }, 250)
  });

  const picked = props.cards[cardInfo.index];

  return (
    <div className="mainCardContainer">
      {props.cards.map((x, i) =>
        <DeckCard
          key={x.uuid}
          entry={x}
          isDisabled={props.isDisabled}
          onChange={() => props.updateCardsCallBack(props.cards)}
          onRemove={() => {
            props.cards.splice(i, 1)
            props.updateCardsCallBack(props.cards);
          }}
          onPickArt={() => {
            setCardInfo({ name: x.card.name, index: i })
            setSetCode("")
            onOpen();
          }} />
      )
      }
      <Modal isOpen={isOpen} onClose={onClose} size={"6xl"}>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Art Picker</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            {isOpen && picked ?
              <div>
                <div>
                  <span style={{ marginRight: "10px" }}>Setcode Search: </span><Input style={{ width: "20%" }} onChange={(x) => cardSearchChanged(x.target.value)} /></div>
                <ArtPicker cardName={cardInfo.name} card={picked.card} artOnly={entryTemplateId(picked) !== SCAN_TEMPLATE_ID} setNewArt={(x: Card) => {
                  picked.card = x;
                  // Picking a printing means "use this art", so drop any uploaded art.
                  delete picked.customArt;
                  props.updateCardsCallBack(props.cards);
                  onClose();
                }} setCode={setCode} />
              </div>
              : null}
          </ModalBody>
        </ModalContent>
      </Modal>
    </div>



  )
}

export default CardDisplay
