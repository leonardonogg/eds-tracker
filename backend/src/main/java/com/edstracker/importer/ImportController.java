package com.edstracker.importer;

import java.io.IOException;

import com.edstracker.common.exception.BadRequestException;
import com.edstracker.importer.dto.ImportResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/imports")
@Tag(name = "Imports", description = "Import bank and credit card statements")
public class ImportController {

	private final ImportService importService;

	public ImportController(ImportService importService) {
		this.importService = importService;
	}

	@PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ImportResponse importStatement(
			@RequestParam("accountId") Long accountId,
			@RequestParam("file") MultipartFile file,
			@RequestParam(name = "applyBalanceSnapshot", defaultValue = "true") boolean applyBalanceSnapshot
	) {
		byte[] content = readBytes(file);
		return importService.importStatement(accountId, content, applyBalanceSnapshot);
	}

	private byte[] readBytes(MultipartFile file) {
		try {
			return file.getBytes();
		}
		catch (IOException ex) {
			throw new BadRequestException("Failed to read uploaded statement file", ex);
		}
	}

}
