// Demo datasheet excerpts — facts verified 2026-11-28 against public datasheet
// summaries (see BUILD_NOTES.md for sources). Keep excerpts short: the QA
// model has a 512-token context window, so we chunk anyway, but short,
// section-labelled text gives the best answers.
const DEMOS = {
  rp2040: {
    name: "RP2040 (Raspberry Pi)",
    source: "Raspberry Pi RP2040 datasheet — excerpts, sections: Features, Electrical Characteristics, GPIO",
    text: [
      "[Features] The RP2040 is a dual-core Arm Cortex-M0+ microcontroller. The maximum specified system clock is 133 MHz. It has 264 kB of embedded SRAM in 6 banks.",
      "[GPIO] RP2040 provides 30 user-bank GPIO signals, numbered GP0 to GP29. Each GPIO can be configured for multiple functions, including UART, I2C, SPI and PWM.",
      "[GPIO / ADC] GPIO26 to GPIO29 can be used as analog inputs ADC0 to ADC3. The ADC is 12-bit with 4 channels and runs at up to 500 ksps.",
      "[Power] The digital core supply DVDD is 1.1 V nominal. The digital I/O supply IOVDD is 1.8 V to 3.3 V, nominal 1.8 V or 3.3 V. The I/O supply range is 1.62 V to 3.63 V.",
      "[Power / limits] RP2040 GPIOs are not 5 V tolerant. The absolute-maximum voltage at a digital IO pin is minus 0.5 V to IOVDD plus 0.5 V. These are stress limits, not recommended logic levels.",
      "[Package] The RP2040 is supplied in a 56-pin QFN package, 7 mm by 7 mm. It has 30 multifunction GPIO pins plus 6 dedicated pins for the SPI flash interface, supporting XIP.",
      "[Typical circuit] A typical application powers the chip from 3.3 V into VREG_VIN, uses the on-chip regulator to make the 1.1 V core supply, and fits a 1 uF capacitor to ground close to the VREG_VIN pin. When the USB PHY is used, USB_VDD must be 3.135 V to 3.63 V."
    ].join("\n")
  },
  esp32s3: {
    name: "ESP32-S3 (Espressif)",
    source: "Espressif ESP32-S3 datasheet v2.2 — excerpts, sections: Features, Pin Definitions, DC Characteristics",
    text: [
      "[Features] The ESP32-S3 is a low-power MCU-based system on a chip with integrated 2.4 GHz Wi-Fi (IEEE 802.11 b/g/n) and Bluetooth 5 Low Energy. It has a dual-core Xtensa 32-bit LX7 microprocessor with a clock speed of up to 240 MHz.",
      "[GPIO] The chip has 45 GPIOs: GPIO0 to GPIO21 and GPIO26 to GPIO48. GPIO22 to GPIO25 do not exist.",
      "[GPIO / voltage] All GPIOs are 3.3 V only, not 5 V tolerant. Plan for 20 mA per pin or less, and drive relays, motors and LED strips through a transistor or driver.",
      "[Power] The operating voltage is 3.0 V to 3.6 V. The chip is supplied in a QFN56 package, 7 mm by 7 mm.",
      "[USB] The ESP32-S3 has a built-in USB controller on GPIO19 (D minus) and GPIO20 (D plus). It can act as a USB serial/JTAG device or, with the right code, as a keyboard, mouse, MIDI or storage device, without any separate USB chip.",
      "[Strapping] The ESP32-S3 reads four strapping pins once, at power-up or reset: GPIO0, GPIO3, GPIO45 and GPIO46. GPIO45 pulled HIGH wrongly can stop the chip booting, because it selects the flash and PSRAM supply voltage.",
      "[ADC] The ESP32-S3 has two 12-bit ADCs: ADC1 on GPIO1 to GPIO10 and ADC2 on GPIO11 to GPIO20, ten channels each.",
      "[Typical circuit] A typical DevKitC-1 board carries an ESP32-S3-WROOM-1 module, a 3.3 V LDO regulator, a USB-to-UART bridge, BOOT and RST buttons, and two USB-C ports: a UART port on the left and a native USB port on the right."
    ].join("\n")
  }
};

const DEMO_QUESTIONS = {
  rp2040: [
    // Most reliable first (GPIO count, max clock); the I/O-voltage question
    // stays — it must pass with the re-rank fix, not be hidden.
    "How many GPIO pins does the RP2040 have?",
    "What is the maximum system clock?",
    "What is the I/O supply voltage?",
    "Is the RP2040 5V tolerant?"
  ],
  esp32s3: [
    "How many GPIOs does the ESP32-S3 have?",
    "Which pins are used for USB?",
    "Which pins are strapping pins?",
    "What is the operating voltage?"
  ]
};
