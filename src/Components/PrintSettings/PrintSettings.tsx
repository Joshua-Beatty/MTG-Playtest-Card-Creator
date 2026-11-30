import { Checkbox, FormControl, FormHelperText, FormLabel, IconButton, Modal, ModalBody, ModalCloseButton, ModalContent, ModalHeader, ModalOverlay, Select, Stack, useDisclosure } from '@chakra-ui/react'
import { FaGear } from "react-icons/fa6";
import type { DfcMode, PrintOptions } from '../../tools/printDeck';

/** A gear button that opens the print options. Changes apply (and are saved by the caller) as they are made. */
function PrintSettings(props: { options: PrintOptions, onChange: (options: PrintOptions) => void, isDisabled: boolean }) {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const { options, onChange } = props;

  return (
    <>
      <IconButton aria-label='Print settings' icon={<FaGear />} fontSize='20px' marginLeft={"10px"} isDisabled={props.isDisabled} onClick={onOpen} />
      <Modal isOpen={isOpen} onClose={onClose}>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Print settings</ModalHeader>
          <ModalCloseButton />
          <ModalBody paddingBottom={6}>
            <Stack spacing={6}>
              <FormControl>
                <Checkbox isChecked={options.bleed} onChange={(x) => onChange({ ...options, bleed: x.target.checked })}>
                  Bleed edge (0.25 cm)
                </Checkbox>
                <FormHelperText>Extends each card's edge colour past the cut line, so an off-centre cut shows no white.</FormHelperText>
              </FormControl>
              <FormControl>
                <FormLabel>Double-faced cards</FormLabel>
                <Select value={options.dfc} onChange={(x) => onChange({ ...options, dfc: x.target.value as DfcMode })}>
                  <option value="inline">Faces side by side</option>
                  <option value="duplex-long">Own sheets, two-sided (flip on long edge)</option>
                  <option value="duplex-short">Own sheets, two-sided (flip on short edge)</option>
                </Select>
                <FormHelperText>
                  {options.dfc === "inline"
                    ? "Front and back print next to each other."
                    : "Double-faced cards come first in the PDF: odd pages are fronts, even pages are their backs."}
                </FormHelperText>
              </FormControl>
            </Stack>
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  )
}

export default PrintSettings
