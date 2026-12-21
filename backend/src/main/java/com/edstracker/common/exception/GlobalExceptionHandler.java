package com.edstracker.common.exception;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import com.edstracker.importer.parser.StatementParseException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class GlobalExceptionHandler {

	private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

	@ExceptionHandler(ResourceNotFoundException.class)
	public ProblemDetail handleResourceNotFound(ResourceNotFoundException ex) {
		return createProblemDetail(HttpStatus.NOT_FOUND, "Resource Not Found", ex.getMessage());
	}

	@ExceptionHandler(BadRequestException.class)
	public ProblemDetail handleBadRequest(BadRequestException ex) {
		return createProblemDetail(HttpStatus.BAD_REQUEST, "Bad Request", ex.getMessage());
	}

	@ExceptionHandler(StatementParseException.class)
	public ProblemDetail handleStatementParse(StatementParseException ex) {
		return createProblemDetail(HttpStatus.BAD_REQUEST, "Bad Request", ex.getMessage());
	}

	@ExceptionHandler(ConflictException.class)
	public ProblemDetail handleConflict(ConflictException ex) {
		return createProblemDetail(HttpStatus.CONFLICT, "Conflict", ex.getMessage());
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
		ProblemDetail problemDetail = createProblemDetail(
				HttpStatus.BAD_REQUEST,
				"Validation Failed",
				"One or more fields have invalid values"
		);
		Map<String, String> errors = new LinkedHashMap<>();
		for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
			String message = fieldError.getDefaultMessage() != null ? fieldError.getDefaultMessage() : "Invalid value";
			errors.merge(fieldError.getField(), message, (existing, added) -> existing + "; " + added);
		}
		problemDetail.setProperty("errors", errors);
		return problemDetail;
	}

	@ExceptionHandler(MethodArgumentTypeMismatchException.class)
	public ProblemDetail handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
		String name = ex.getName();
		String detail = (name != null && !name.isBlank())
				? "Invalid value for parameter '" + name + "'"
				: "Invalid request parameter";
		return createProblemDetail(HttpStatus.BAD_REQUEST, "Bad Request", detail);
	}

	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ProblemDetail handleMessageNotReadable(HttpMessageNotReadableException ex) {
		return createProblemDetail(
				HttpStatus.BAD_REQUEST,
				"Bad Request",
				"Malformed request body or invalid field value"
		);
	}

	@ExceptionHandler(DataIntegrityViolationException.class)
	public ProblemDetail handleDataIntegrityViolation(DataIntegrityViolationException ex) {
		log.warn("Data integrity violation", ex);
		return createProblemDetail(
				HttpStatus.CONFLICT,
				"Conflict",
				"Operation conflicts with existing data"
		);
	}

	@ExceptionHandler(MissingServletRequestParameterException.class)
	public ProblemDetail handleMissingRequestParameter(MissingServletRequestParameterException ex) {
		String name = ex.getParameterName();
		String detail = (name != null && !name.isBlank())
				? "Missing required parameter '" + name + "'"
				: "Missing required request parameter";
		return createProblemDetail(HttpStatus.BAD_REQUEST, "Bad Request", detail);
	}

	@ExceptionHandler(MissingServletRequestPartException.class)
	public ProblemDetail handleMissingRequestPart(MissingServletRequestPartException ex) {
		String name = ex.getRequestPartName();
		String detail = (name != null && !name.isBlank())
				? "Missing required part '" + name + "'"
				: "Missing required request part";
		return createProblemDetail(HttpStatus.BAD_REQUEST, "Bad Request", detail);
	}

	@ExceptionHandler(MaxUploadSizeExceededException.class)
	public ProblemDetail handleMaxUploadSizeExceeded(MaxUploadSizeExceededException ex) {
		return createProblemDetail(
				HttpStatus.CONTENT_TOO_LARGE,
				"Content Too Large",
				"Uploaded file exceeds the maximum allowed size"
		);
	}

	@ExceptionHandler(MultipartException.class)
	public ProblemDetail handleMultipartException(MultipartException ex) {
		return createProblemDetail(
				HttpStatus.BAD_REQUEST,
				"Bad Request",
				"Invalid or malformed multipart request"
		);
	}

	@ExceptionHandler(HttpRequestMethodNotSupportedException.class)
	public ResponseEntity<ProblemDetail> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
		String method = ex.getMethod();
		String detail = (method != null && !method.isBlank())
				? "HTTP method '" + method + "' is not supported for this endpoint"
				: "HTTP method is not supported for this endpoint";
		ProblemDetail problemDetail = createProblemDetail(
				HttpStatus.METHOD_NOT_ALLOWED,
				"Method Not Allowed",
				detail
		);
		ResponseEntity.BodyBuilder response = ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
				.contentType(MediaType.APPLICATION_PROBLEM_JSON);
		Set<HttpMethod> supported = ex.getSupportedHttpMethods();
		if (supported != null && !supported.isEmpty()) {
			response.allow(supported.toArray(HttpMethod[]::new));
		}
		return response.body(problemDetail);
	}

	@ExceptionHandler(NoResourceFoundException.class)
	public ProblemDetail handleNoResourceFound(NoResourceFoundException ex) {
		return createProblemDetail(
				HttpStatus.NOT_FOUND,
				"Resource Not Found",
				"The requested endpoint does not exist"
		);
	}

	@ExceptionHandler(HttpMediaTypeNotSupportedException.class)
	public ProblemDetail handleMediaTypeNotSupported(HttpMediaTypeNotSupportedException ex) {
		return createProblemDetail(
				HttpStatus.UNSUPPORTED_MEDIA_TYPE,
				"Unsupported Media Type",
				"Content type is not supported for this endpoint"
		);
	}

	@ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
	public ResponseEntity<Void> handleMediaTypeNotAcceptable(HttpMediaTypeNotAcceptableException ex) {
		return ResponseEntity.status(HttpStatus.NOT_ACCEPTABLE).build();
	}

	@ExceptionHandler(Exception.class)
	public ProblemDetail handleUnexpectedException(Exception ex) {
		log.error("Unhandled exception", ex);
		return createProblemDetail(
				HttpStatus.INTERNAL_SERVER_ERROR,
				"Internal Server Error",
				"An unexpected error occurred"
		);
	}

	private ProblemDetail createProblemDetail(HttpStatus status, String title, String detail) {
		ProblemDetail problemDetail = ProblemDetail.forStatusAndDetail(status, detail);
		problemDetail.setTitle(title);
		return problemDetail;
	}

}
